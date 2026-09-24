#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ASSETS="$ROOT/assets"
OUT="$ASSETS/profile-maodie-pixel.svg"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

# Full-body original meme frame, pinned by upstream commit and Git blob identity.
SOURCE_REPO="yr-96/meme-library"
SOURCE_COMMIT="4aac9fcefcb753e17cc046fb8da1da7a6581bd6b"
SOURCE_BLOB="5e8207b02185c29f5af733e0bce6ed7be51ffeb4"
SOURCE_PATH="examples/sample_lib/maodie_cats/cat_blank_stare_01.png"
SOURCE_URL="https://raw.githubusercontent.com/${SOURCE_REPO}/${SOURCE_COMMIT}/${SOURCE_PATH}"

curl --fail --location --silent --show-error   --retry 4 --retry-all-errors   "$SOURCE_URL" -o "$TMP/source.png"

size="$(wc -c < "$TMP/source.png" | tr -d '[:space:]')"
actual_blob="$(
  { printf 'blob %s\0' "$size"; cat "$TMP/source.png"; } |
  sha1sum | awk '{print $1}'
)"
if [ "$actual_blob" != "$SOURCE_BLOB" ]; then
  echo "maodie source blob mismatch: expected $SOURCE_BLOB, got $actual_blob" >&2
  exit 1
fi

if command -v magick >/dev/null 2>&1; then
  IM=(magick)
elif command -v convert >/dev/null 2>&1; then
  IM=(convert)
else
  echo "ImageMagick is required" >&2
  exit 1
fi

mkdir -p "$ASSETS"

RENDER_CONTRACT="$(
  cd "$ROOT"
  node --input-type=module -e "import { PROFILE_RENDER_CONTRACT } from './scripts/profile-visual-contracts.mjs'; process.stdout.write(String(PROFILE_RENDER_CONTRACT));"
)"

# Keep the whole sitting cat (head, torso, both forelegs and feet).  The mask
# deliberately removes the shelf/background before the low-resolution pass.
"${IM[@]}" "$TMP/source.png"   -crop 760x1330+155+245 +repage   "$TMP/crop.png"

"${IM[@]}" -size 760x1330 xc:black \
  -fill white -stroke none \
  -draw "polygon 60,285 68,195 108,118 170,66 255,32 385,34 485,72 530,145 545,260 555,405 580,570 600,735 605,900 595,1030 570,1140 530,1225 480,1220 420,1310 340,1315 300,1260 285,1140 250,1010 220,975 205,895 192,790 180,685 165,575 145,475 108,385" \
  "$TMP/mask.png"

"${IM[@]}" "$TMP/crop.png" "$TMP/mask.png"   -alpha off -compose CopyOpacity -composite   "$TMP/cutout.png"

# Pixelization is an actual raster transform: downsample -> color reduction ->
# nearest-neighbour upscale.  No generative image model is involved.
"${IM[@]}" "$TMP/cutout.png" \
  -resize 50x88! \
  -colors 64 -dither None \
  -filter point -resize 150x264! \
  -channel A -threshold 50% +channel \
  -strip "$TMP/pixel.png"

PNG_B64="$(base64 -w0 "$TMP/pixel.png")"

cat > "$OUT" <<SVG
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 282" role="img"
     aria-label="Pixel maodie desk pet"
     data-render-contract="$RENDER_CONTRACT"
     data-profile-pet="maodie-pixel-v4"
     data-source-repository="$SOURCE_REPO"
     data-source-commit="$SOURCE_COMMIT"
     data-source-blob="$SOURCE_BLOB">
  <style>
    @media (prefers-reduced-motion: reduce) {
      #maodie-motion { display: none; }
      #maodie-static { display: inline; }
    }
  </style>
  <g id="maodie-motion">
    <animateTransform attributeName="transform" type="translate"
      values="24 0;1026 0;1026 0;24 0;24 0"
      keyTimes="0;0.39;0.50;0.89;1"
      dur="28s" repeatCount="indefinite"/>
    <g transform="translate(75 0)">
      <g>
        <animateTransform attributeName="transform" type="scale"
          values="1 1;1 1;-1 1;-1 1;1 1"
          keyTimes="0;0.49;0.50;0.99;1"
          dur="28s" repeatCount="indefinite"/>
        <g transform="translate(-75 0)">
          <ellipse cx="75" cy="270" rx="45" ry="7" fill="#000" opacity="0.16"/>
          <g transform="translate(75 132)">
            <g>
              <animateTransform attributeName="transform" type="rotate"
                values="-1.6;1.3;-1.0;1.5;-1.6"
                dur="1.02s" repeatCount="indefinite"/>
              <g transform="translate(-75 -132)">
                <g>
                  <animateTransform attributeName="transform" type="translate"
                    values="0 6;0 1;0 5;0 0;0 6"
                    dur="0.72s" repeatCount="indefinite"/>
                  <image x="0" y="0" width="150" height="264"
                    preserveAspectRatio="xMidYMax meet"
                    image-rendering="pixelated"
                    href="data:image/png;base64,$PNG_B64"/>
                </g>
              </g>
            </g>
          </g>
        </g>
      </g>
    </g>
  </g>
  <g id="maodie-static" style="display:none">
    <ellipse cx="600" cy="270" rx="45" ry="7" fill="#000" opacity="0.16"/>
    <image x="525" y="0" width="150" height="264"
      preserveAspectRatio="xMidYMax meet"
      image-rendering="pixelated"
      href="data:image/png;base64,$PNG_B64"/>
  </g>
</svg>
SVG
