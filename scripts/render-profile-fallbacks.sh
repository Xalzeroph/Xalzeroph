#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

CHROME="${PROFILE_CHROME_PATH:-$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser || true)}"
IM="${PROFILE_IMAGEMAGICK_PATH:-$(command -v magick || command -v convert || true)}"
CAPTURE="$ROOT/scripts/capture-profile-fallback.mjs"
CAPTURE_BATCH="$ROOT/scripts/capture-profile-fallback-batch.mjs"

if [[ -z "$CHROME" ]]; then
  echo "Chrome/Chromium is required for animated SVG fallback capture." >&2
  exit 1
fi
if [[ -z "$IM" ]]; then
  echo "ImageMagick is required for GIF fallback assembly." >&2
  exit 1
fi
for helper in "$CAPTURE" "$CAPTURE_BATCH"; do
  [[ -f "$helper" ]] || { echo "Missing fallback capture helper: $helper" >&2; exit 1; }
done

mkdir -p data/profile
HASH_FILE="data/profile/fallback-hashes.json"
[[ -f "$HASH_FILE" ]] || printf '{}\n' > "$HASH_FILE"

TIMES="${PROFILE_FALLBACK_TIMES:-500,1800,3100,4400,5700,7000,8300,9600}"
FRAME_DELAY="${PROFILE_FALLBACK_DELAY:-18}"
COLOR_COUNT="${PROFILE_FALLBACK_COLORS:-160}"
MAX_BYTES="${PROFILE_FALLBACK_MAX_BYTES:-6291456}"

cpu_count="$(getconf _NPROCESSORS_ONLN 2>/dev/null || nproc 2>/dev/null || echo 2)"
if [[ -n "${PROFILE_FALLBACK_JOBS:-}" ]]; then
  ASSEMBLY_JOBS="$PROFILE_FALLBACK_JOBS"
else
  ASSEMBLY_JOBS="$cpu_count"
  (( ASSEMBLY_JOBS > 4 )) && ASSEMBLY_JOBS=4
fi
if [[ -n "${PROFILE_FALLBACK_CAPTURE_JOBS:-}" ]]; then
  CAPTURE_JOBS="$PROFILE_FALLBACK_CAPTURE_JOBS"
else
  CAPTURE_JOBS=$((cpu_count * 2))
  (( CAPTURE_JOBS > 8 )) && CAPTURE_JOBS=8
fi
[[ "$ASSEMBLY_JOBS" =~ ^[1-9][0-9]*$ ]] || { echo "PROFILE_FALLBACK_JOBS must be a positive integer" >&2; exit 1; }
[[ "$CAPTURE_JOBS" =~ ^[1-9][0-9]*$ ]] || { echo "PROFILE_FALLBACK_CAPTURE_JOBS must be a positive integer" >&2; exit 1; }
(( ASSEMBLY_JOBS > 8 )) && ASSEMBLY_JOBS=8
(( CAPTURE_JOBS > 12 )) && CAPTURE_JOBS=12

stems=(header galaxy research)
locales=("" "-zh")
themes=(dark light)
capture_hash="$(cat "$CAPTURE" "$CAPTURE_BATCH" | sha256sum | awk '{print $1}')"
renderer_fingerprint="$capture_hash|times=$TIMES|width=720|delay=$FRAME_DELAY|colors=$COLOR_COUNT"

declare -A cached
while IFS=$'\t' read -r key value; do
  [[ -n "$key" ]] && cached["$key"]="$value"
done < <(
  python3 - "$HASH_FILE" <<'PY'
import json, sys
try:
    data = json.load(open(sys.argv[1], encoding="utf-8"))
except Exception:
    data = {}
for key, value in sorted(data.items()):
    print(f"{key}\t{value}")
PY
)

work_root="$(mktemp -d)"
logs_dir="$work_root/logs"
updates_dir="$work_root/updates"
mkdir -p "$logs_dir" "$updates_dir"
trap 'rm -rf "$work_root"' EXIT

sources=()
keys=()
safes=()
temps=()
heights=()

for stem in "${stems[@]}"; do
  for locale in "${locales[@]}"; do
    for theme in "${themes[@]}"; do
      src="assets/profile-${stem}-mobile${locale}-${theme}.svg"
      [[ -f "$src" ]] || { echo "Missing fallback source: $src" >&2; exit 1; }
      out="${src%.svg}.gif"
      source_hash="$(sha256sum "$src" | awk '{print $1}')"
      render_key="$(printf '%s|%s' "$source_hash" "$renderer_fingerprint" | sha256sum | awk '{print $1}')"
      if [[ -f "$out" && "${cached[$src]:-}" == "$render_key" ]]; then
        echo "unchanged fallback source: $src"
        continue
      fi
      safe="$(basename "${src%.svg}")"
      tmp="$(mktemp -d "$work_root/${safe}.XXXXXX")"
      height="$(python3 - "$src" <<'PY'
import re, sys
source = open(sys.argv[1], encoding="utf-8").read()
match = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', source)
print(max(160, min(1000, round(float(match.group(2)) if match else 420))))
PY
)"
      sources+=("$src")
      keys+=("$render_key")
      safes+=("$safe")
      temps+=("$tmp")
      heights+=("$height")
    done
  done
done

if (( ${#sources[@]} == 0 )); then
  echo "all animated fallbacks are current"
  exit 0
fi

manifest_tsv="$work_root/manifest.tsv"
manifest_json="$work_root/manifest.json"
: > "$manifest_tsv"
for index in "${!sources[@]}"; do
  printf '%s\t%s\t%s\n' "${sources[$index]}" "${temps[$index]}/frames" "${heights[$index]}" >> "$manifest_tsv"
done
python3 - "$manifest_tsv" "$manifest_json" <<'PY'
import json, sys
rows = []
for line in open(sys.argv[1], encoding="utf-8"):
    source, output, height = line.rstrip("\n").split("\t")
    rows.append({"sourcePath": source, "outputDir": output, "height": int(height)})
with open(sys.argv[2], "w", encoding="utf-8") as handle:
    json.dump(rows, handle)
PY

echo "capturing ${#sources[@]} fallback surface(s) in one Chromium process with $CAPTURE_JOBS page worker(s)"
batch_ok=1
if ! node "$CAPTURE_BATCH" "$CHROME" "$manifest_json" "$TIMES" "$CAPTURE_JOBS"; then
  batch_ok=0
  echo "Shared-browser capture failed; falling back to isolated capture sessions." >&2
fi

capture_isolated() {
  local index="$1" attempt=1
  local src="${sources[$index]}" tmp="${temps[$index]}" height="${heights[$index]}"
  rm -rf "$tmp/frames"
  while ! node "$CAPTURE" "$CHROME" "$src" "$tmp/frames" "$height" "$TIMES"; do
    if (( attempt >= 3 )); then
      echo "Fallback capture failed after $attempt attempts: $src" >&2
      return 1
    fi
    echo "Retrying isolated fallback capture ($attempt/3): $src" >&2
    rm -rf "$tmp/frames"
    sleep "$attempt"
    attempt=$((attempt + 1))
  done
}

if (( batch_ok == 0 )); then
  isolated_jobs="$ASSEMBLY_JOBS"
  (( isolated_jobs > 2 )) && isolated_jobs=2
  running=0
  failed=0
  for index in "${!sources[@]}"; do
    while (( running >= isolated_jobs )); do
      if wait -n; then :; else failed=1; fi
      running=$((running - 1))
    done
    capture_isolated "$index" > "$logs_dir/capture-${safes[$index]}.log" 2>&1 &
    running=$((running + 1))
  done
  while (( running > 0 )); do
    if wait -n; then :; else failed=1; fi
    running=$((running - 1))
  done
  for log in "$logs_dir"/capture-*.log; do
    [[ -f "$log" ]] && cat "$log"
  done
  (( failed == 0 )) || { echo "Animated fallback capture failed." >&2; exit 1; }
fi

assemble_one() {
  local index="$1"
  local src="${sources[$index]}" render_key="${keys[$index]}" safe="${safes[$index]}" tmp="${temps[$index]}"
  local out temp_out unique_frames gif_size

  unique_frames="$(sha256sum "$tmp"/frames/frame-*.png | awk '{print $1}' | sort -u | wc -l)"
  if (( unique_frames < 2 )); then
    echo "Animated fallback capture is static: $src" >&2
    return 1
  fi

  out="${src%.svg}.gif"
  temp_out="$tmp/output.gif"
  "$IM" -delay "$FRAME_DELAY" -loop 0 "$tmp"/frames/frame-*.png \
    -colors "$COLOR_COUNT" -dither FloydSteinberg -layers Optimize -strip "$temp_out"

  gif_size="$(stat -c%s "$temp_out")"
  if (( gif_size > MAX_BYTES )); then
    echo "Animated fallback exceeds byte budget: $out ($gif_size bytes)" >&2
    return 1
  fi

  mv -f "$temp_out" "$out"
  printf '%s\t%s\n' "$src" "$render_key" > "$updates_dir/${safe}.tsv"
  echo "generated $out (${unique_frames} unique frames, ${gif_size} bytes)"
}

echo "assembling ${#sources[@]} GIF fallback(s) with $ASSEMBLY_JOBS worker(s)"
running=0
failed=0
for index in "${!sources[@]}"; do
  while (( running >= ASSEMBLY_JOBS )); do
    if wait -n; then :; else failed=1; fi
    running=$((running - 1))
  done
  assemble_one "$index" > "$logs_dir/assemble-${safes[$index]}.log" 2>&1 &
  running=$((running + 1))
done
while (( running > 0 )); do
  if wait -n; then :; else failed=1; fi
  running=$((running - 1))
done
for log in "$logs_dir"/assemble-*.log; do
  [[ -f "$log" ]] && cat "$log"
done
(( failed == 0 )) || { echo "Animated fallback assembly failed." >&2; exit 1; }

python3 - "$HASH_FILE" "$updates_dir" <<'PY'
import glob
import json
import os
import sys

path, updates_dir = sys.argv[1:]
try:
    data = json.load(open(path, encoding="utf-8"))
except Exception:
    data = {}

for update in glob.glob(os.path.join(updates_dir, "*.tsv")):
    source, key = open(update, encoding="utf-8").read().rstrip("\n").split("\t", 1)
    data[source] = key

temp = path + ".tmp"
with open(temp, "w", encoding="utf-8") as handle:
    json.dump(data, handle, indent=2, sort_keys=True)
    handle.write("\n")
os.replace(temp, path)
PY

echo "animated fallback rendering complete"
