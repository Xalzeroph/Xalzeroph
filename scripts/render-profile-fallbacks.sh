#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
CHROME="$(command -v google-chrome || command -v google-chrome-stable || command -v chromium || command -v chromium-browser || true)"
IM="$(command -v magick || command -v convert || true)"
if [[ -z "$CHROME" ]]; then
  echo "Chrome/Chromium is required for animated SVG fallback capture." >&2
  exit 1
fi
if [[ -z "$IM" ]]; then
  echo "ImageMagick is required for GIF fallback assembly." >&2
  exit 1
fi
mkdir -p data/profile
HASH_FILE="data/profile/fallback-hashes.json"
python3 - "$HASH_FILE" <<'PY'
import json,sys,os
p=sys.argv[1]
if not os.path.exists(p):
    os.makedirs(os.path.dirname(p),exist_ok=True)
    open(p,'w').write('{}\n')
PY

stems=(header galaxy research)
locales=("" "-zh")
themes=(dark light)
times=(500 1800 3100 4400 5700 7000 8300 9600)

for stem in "${stems[@]}"; do
  for locale in "${locales[@]}"; do
    for theme in "${themes[@]}"; do
      src="assets/profile-${stem}-mobile${locale}-${theme}.svg"
      [[ -f "$src" ]] || { echo "Missing fallback source: $src" >&2; exit 1; }
      out="${src%.svg}.gif"
      source_hash="$(sha256sum "$src" | awk '{print $1}')"
      cached_hash="$(python3 - "$HASH_FILE" "$src" <<'PY'
import json,sys
try: data=json.load(open(sys.argv[1]))
except: data={}
print(data.get(sys.argv[2],''))
PY
)"
      if [[ -f "$out" && "$source_hash" == "$cached_hash" ]]; then
        echo "unchanged fallback source: $src"
        continue
      fi
      tmp="$(mktemp -d)"
      height="$(python3 - "$src" <<'PY'
import re,sys
s=open(sys.argv[1],encoding='utf-8').read()
m=re.search(r'viewBox="0 0 ([\d.]+) ([\d.]+)"',s)
print(max(160, min(1000, round(float(m.group(2)) if m else 420))))
PY
)"
      i=0
      for budget in "${times[@]}"; do
        frame="$tmp/frame-$(printf '%02d' "$i").png"
        "$CHROME" --headless=new --disable-gpu --no-sandbox --hide-scrollbars           --force-device-scale-factor=1 --window-size="720,${height}"           --run-all-compositor-stages-before-draw --virtual-time-budget="$budget"           --screenshot="$frame" "file://$ROOT/$src" >/dev/null 2>&1
        i=$((i+1))
      done
      unique_frames="$(sha256sum "$tmp"/frame-*.png | awk '{print $1}' | sort -u | wc -l)"
      if [[ "$unique_frames" -lt 2 ]]; then
        echo "Animated fallback capture is static: $src" >&2
        rm -rf "$tmp"
        exit 1
      fi
      "$IM" -delay 18 -loop 0 "$tmp"/frame-*.png -colors 160 -dither FloydSteinberg -layers Optimize -strip "$out"
      rm -rf "$tmp"
      gif_size="$(stat -c%s "$out")"
      if [[ "$gif_size" -gt 6291456 ]]; then
        echo "Animated fallback exceeds 6 MiB budget: $out ($gif_size bytes)" >&2
        exit 1
      fi
      python3 - "$HASH_FILE" "$src" "$source_hash" <<'PY'
import json,sys
p,key,value=sys.argv[1:]
try: data=json.load(open(p))
except: data={}
data[key]=value
open(p,'w').write(json.dumps(data,indent=2,sort_keys=True)+'\n')
PY
      echo "generated $out"
    done
  done
done
