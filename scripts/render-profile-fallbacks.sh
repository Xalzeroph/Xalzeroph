#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

MODE="${1:-render}"
if [[ "$MODE" != "render" && "$MODE" != "--needs-render" ]]; then
  echo "usage: $0 [--needs-render]" >&2
  exit 2
fi

CHROME="${PROFILE_CHROME_PATH:-$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser || true)}"
IM="${PROFILE_IMAGEMAGICK_PATH:-$(command -v magick || command -v convert || true)}"
CAPTURE="$ROOT/scripts/capture-profile-fallback.mjs"

if [[ ! -f "$CAPTURE" ]]; then
  echo "Missing fallback capture helper: $CAPTURE" >&2
  exit 1
fi

mkdir -p data/profile
HASH_FILE="data/profile/fallback-hashes.json"
[[ -f "$HASH_FILE" ]] || printf '{}\n' > "$HASH_FILE"

TIMES="${PROFILE_FALLBACK_TIMES:-500,1800,3100,4400,5700,7000,8300,9600}"
FRAME_DELAY="${PROFILE_FALLBACK_DELAY:-18}"
COLOR_COUNT="${PROFILE_FALLBACK_COLORS:-160}"
MAX_BYTES="${PROFILE_FALLBACK_MAX_BYTES:-6291456}"

cpu_count="$(getconf _NPROCESSORS_ONLN 2>/dev/null || nproc 2>/dev/null || echo 2)"
if [[ -n "${PROFILE_FALLBACK_JOBS:-}" ]]; then
  JOBS="$PROFILE_FALLBACK_JOBS"
else
  JOBS="$cpu_count"
  (( JOBS > 4 )) && JOBS=4
fi
[[ "$JOBS" =~ ^[1-9][0-9]*$ ]] || { echo "PROFILE_FALLBACK_JOBS must be a positive integer" >&2; exit 1; }
(( JOBS > 8 )) && JOBS=8

mapfile -t stems < <(node --input-type=module -e "import('./scripts/profile-platform-contracts.mjs').then(m=>{for(const stem of m.PROFILE_MOBILE_GIF_FALLBACK_STEMS) console.log(stem)})")
if (( ${#stems[@]} == 0 )); then
  if [[ "$MODE" == "--needs-render" ]]; then
    printf 'false\n'
  else
    echo "animated mobile GIF fallbacks disabled by platform policy"
  fi
  exit 0
fi
locales=("" "-zh")
themes=(dark light)
capture_hash="$(sha256sum "$CAPTURE" | awk '{print $1}')"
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

sources=()
keys=()

for stem in "${stems[@]}"; do
  for locale in "${locales[@]}"; do
    for theme in "${themes[@]}"; do
      src="assets/profile-${stem}-mobile${locale}-${theme}.svg"
      [[ -f "$src" ]] || { echo "Missing fallback source: $src" >&2; exit 1; }
      out="${src%.svg}.gif"
      source_hash="$(sha256sum "$src" | awk '{print $1}')"
      render_key="$(printf '%s|%s' "$source_hash" "$renderer_fingerprint" | sha256sum | awk '{print $1}')"
      if [[ -f "$out" && "${cached[$src]:-}" == "$render_key" ]]; then
        if [[ "$MODE" != "--needs-render" ]]; then
          echo "unchanged fallback source: $src"
        fi
        continue
      fi
      sources+=("$src")
      keys+=("$render_key")
    done
  done
done

if [[ "$MODE" == "--needs-render" ]]; then
  if (( ${#sources[@]} == 0 )); then
    printf 'false\n'
  else
    printf 'true\n'
  fi
  exit 0
fi

if (( ${#sources[@]} == 0 )); then
  echo "all animated fallbacks are current"
  exit 0
fi

if [[ -z "$CHROME" ]]; then
  echo "Chrome/Chromium is required for animated SVG fallback capture." >&2
  exit 1
fi
if [[ -z "$IM" ]]; then
  echo "ImageMagick is required for GIF fallback assembly." >&2
  exit 1
fi

work_root="$(mktemp -d)"
logs_dir="$work_root/logs"
updates_dir="$work_root/updates"
mkdir -p "$logs_dir" "$updates_dir"
trap 'rm -rf "$work_root"' EXIT

echo "rendering ${#sources[@]} fallback surface(s) with $JOBS parallel browser session(s)"

render_one() {
  local src="$1"
  local render_key="$2"
  local safe tmp height out temp_out unique_frames gif_size
  safe="$(basename "${src%.svg}")"
  tmp="$(mktemp -d "$work_root/${safe}.XXXXXX")"
  trap "rm -rf -- '$tmp'" EXIT

  height="$(python3 - "$src" <<'PY'
import re, sys
source = open(sys.argv[1], encoding="utf-8").read()
match = re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"', source)
print(max(160, min(1000, round(float(match.group(2)) if match else 420))))
PY
)"

  local attempt=1
  while ! node "$CAPTURE" "$CHROME" "$src" "$tmp/frames" "$height" "$TIMES"; do
    if (( attempt >= 3 )); then
      echo "Fallback capture failed after $attempt attempts: $src" >&2
      return 1
    fi
    echo "Retrying fallback capture ($attempt/3): $src" >&2
    rm -rf "$tmp/frames"
    sleep "$attempt"
    attempt=$((attempt + 1))
  done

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

running=0
failed=0
launched=0

for index in "${!sources[@]}"; do
  while (( running >= JOBS )); do
    if wait -n; then
      :
    else
      failed=1
    fi
    running=$((running - 1))
    if (( failed )); then
      break 2
    fi
  done

  src="${sources[$index]}"
  key="${keys[$index]}"
  safe="$(basename "${src%.svg}")"
  render_one "$src" "$key" > "$logs_dir/${safe}.log" 2>&1 &
  running=$((running + 1))
  launched=$((launched + 1))
done

while (( running > 0 )); do
  if wait -n; then
    :
  else
    failed=1
  fi
  running=$((running - 1))
done

for log in "$logs_dir"/*.log; do
  [[ -f "$log" ]] && cat "$log"
done

if (( failed )); then
  echo "Animated fallback rendering failed." >&2
  exit 1
fi

if (( launched != ${#sources[@]} )); then
  echo "Animated fallback rendering stopped before all surfaces were launched." >&2
  exit 1
fi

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
