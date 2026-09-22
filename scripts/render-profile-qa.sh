#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
command -v rsvg-convert >/dev/null || { echo "rsvg-convert is required" >&2; exit 1; }
MONTAGE="$(command -v montage || true)"
mkdir -p profile-qa/raster
assets=(
  profile-header-dark.svg profile-galaxy-dark.svg profile-research-dark.svg profile-systems-dark.svg
  profile-footprint-dark.svg profile-activity-dark.svg profile-observatory-dark.svg profile-navigation-dark.svg
  profile-header-light.svg profile-galaxy-light.svg profile-research-light.svg profile-systems-light.svg
  profile-footprint-light.svg profile-activity-light.svg profile-observatory-light.svg profile-navigation-light.svg
  profile-header-mobile-dark.svg profile-galaxy-mobile-dark.svg profile-research-mobile-dark.svg
  profile-systems-mobile-dark.svg profile-footprint-mobile-dark.svg profile-activity-mobile-dark.svg profile-observatory-mobile-dark.svg
)
for name in "${assets[@]}"; do
  src="assets/$name"
  [[ -f "$src" ]] || { echo "missing $src" >&2; exit 1; }
  out="profile-qa/raster/${name%.svg}.png"
  rsvg-convert -w 1200 "$src" -o "$out"
  identify "$out" >/dev/null
  [[ "$(stat -c%s "$out")" -gt 5000 ]] || { echo "suspiciously empty raster: $out" >&2; exit 1; }
done
if [[ -n "$MONTAGE" ]]; then
  montage profile-qa/raster/profile-*-dark.png -thumbnail 600x -tile 2x -geometry +12+12 -background '#0b0d12' profile-qa/contact-sheet-dark.png
  montage profile-qa/raster/profile-*-light.png -thumbnail 600x -tile 2x -geometry +12+12 -background '#f5f7fa' profile-qa/contact-sheet-light.png
fi
