#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
MODE="${1:-current}"
[[ "$MODE" == "baseline" || "$MODE" == "current" ]] || { echo "mode must be baseline or current" >&2; exit 1; }
command -v rsvg-convert >/dev/null || { echo "rsvg-convert is required" >&2; exit 1; }
MONTAGE="$(command -v montage || true)"
COMPARE="$(command -v compare || true)"
OUT="profile-qa/$MODE/raster"
mkdir -p "$OUT"
cpu_count="$(getconf _NPROCESSORS_ONLN 2>/dev/null || nproc 2>/dev/null || echo 2)"
JOBS="${PROFILE_QA_JOBS:-$cpu_count}"
[[ "$JOBS" =~ ^[1-9][0-9]*$ ]] || { echo "PROFILE_QA_JOBS must be a positive integer" >&2; exit 1; }
(( JOBS > 8 )) && JOBS=8
assets=(
  profile-header-dark.svg profile-galaxy-dark.svg profile-research-dark.svg profile-systems-dark.svg
  profile-footprint-dark.svg profile-activity-dark.svg profile-observatory-dark.svg profile-navigation-dark.svg
  profile-header-light.svg profile-galaxy-light.svg profile-research-light.svg profile-systems-light.svg
  profile-footprint-light.svg profile-activity-light.svg profile-observatory-light.svg profile-navigation-light.svg
  profile-header-mobile-dark.svg profile-galaxy-mobile-dark.svg profile-research-mobile-dark.svg
  profile-systems-mobile-dark.svg profile-footprint-mobile-dark.svg profile-activity-mobile-dark.svg profile-observatory-mobile-dark.svg
)
render_asset() {
  local name="$1" src out
  src="assets/$name"
  [[ -f "$src" ]] || { echo "missing $src" >&2; return 1; }
  out="$OUT/${name%.svg}.png"
  rsvg-convert -w 1200 "$src" -o "$out"
  identify "$out" >/dev/null
  [[ "$(stat -c%s "$out")" -gt 5000 ]] || {
    echo "suspiciously empty raster: $out" >&2
    return 1
  }
}

running=0
failed=0
for name in "${assets[@]}"; do
  while (( running >= JOBS )); do
    if wait -n; then :; else failed=1; fi
    running=$((running - 1))
  done
  render_asset "$name" &
  running=$((running + 1))
done
while (( running > 0 )); do
  if wait -n; then :; else failed=1; fi
  running=$((running - 1))
done
(( failed == 0 )) || { echo "profile QA rasterization failed" >&2; exit 1; }
if [[ -n "$MONTAGE" ]]; then
  montage "$OUT"/profile-*-dark.png -thumbnail 600x -tile 2x -geometry +12+12 -background '#0b0d12' "profile-qa/contact-sheet-$MODE-dark.png"
  montage "$OUT"/profile-*-light.png -thumbnail 600x -tile 2x -geometry +12+12 -background '#f5f7fa' "profile-qa/contact-sheet-$MODE-light.png"
fi
if [[ "$MODE" == "current" && -d "profile-qa/baseline/raster" && -n "$COMPARE" ]]; then
  report="profile-qa/visual-regression.tsv"
  printf "asset\trmse\n" > "$report"
  for name in "${assets[@]}"; do
    stem="${name%.svg}.png"
    before="profile-qa/baseline/raster/$stem"
    after="$OUT/$stem"
    [[ -f "$before" ]] || continue
    metric="$("$COMPARE" -metric RMSE "$before" "$after" null: 2>&1 >/dev/null || true)"
    printf "%s\t%s\n" "$name" "$metric" >> "$report"
  done
  python3 - "$report" > profile-qa/visual-regression.json <<'PY'
import json,re,sys
rows=[]
for line in open(sys.argv[1],encoding='utf-8').read().splitlines()[1:]:
    if not line.strip(): continue
    asset,metric=line.split('\t',1)
    m=re.search(r'([0-9.]+)\s*\(([0-9.eE+-]+)\)',metric)
    rows.append({"asset":asset,"raw":metric,"rmseNormalized":float(m.group(2)) if m else None})
valid=[x["rmseNormalized"] for x in rows if x["rmseNormalized"] is not None]
print(json.dumps({"contract":"profile-raster-regression-v1","assets":rows,"maxRmse":max(valid) if valid else None,"meanRmse":sum(valid)/len(valid) if valid else None},indent=2))
PY
fi
