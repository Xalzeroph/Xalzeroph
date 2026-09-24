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

"${IM[@]}" -size 760x1330 xc:black   -fill white -stroke none   -draw "polygon 45,285 58,185 100,115 165,65 255,32 385,34 485,72 535,145 560,260 590,405 642,570 682,760 700,970 682,1110 635,1220 565,1285 485,1260 420,1320 335,1320 295,1265 285,1140 250,1010 188,990 150,915 154,790 128,685 112,570 82,470 48,385"   "$TMP/mask.png"

"${IM[@]}" "$TMP/crop.png" "$TMP/mask.png"   -alpha off -compose CopyOpacity -composite   "$TMP/cutout.png"

# Pixelization is an actual raster transform: downsample -> color reduction ->
# nearest-neighbour upscale.  No generative image model is involved.
"${IM[@]}" "$TMP/cutout.png"   -resize 28x48!   -channel RGB -posterize 18 +channel   -filter point -resize 112x192!   -strip "$TMP/pixel.png"

PNG_B64="$(base64 -w0 "$TMP/pixel.png")"

cat > "$OUT" <<SVG
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 200" role="img"
     aria-label="Pixel maodie desk pet"
     data-render-contract="$RENDER_CONTRACT"
     data-profile-pet="maodie-pixel-v2"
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
      values="24 0;1064 0;1064 0;24 0;24 0"
      keyTimes="0;0.39;0.50;0.89;1"
      dur="24s" repeatCount="indefinite"/>
    <ellipse cx="56" cy="190" rx="34" ry="5" fill="#000" opacity="0.16"/>
    <g>
      <animateTransform attributeName="transform" type="translate"
        values="0 5;0 1;0 4;0 0;0 5"
        dur="0.82s" repeatCount="indefinite"/>
      <image x="0" y="0" width="112" height="192"
        preserveAspectRatio="xMidYMax meet"
        image-rendering="pixelated"
        href="data:image/png;base64,$PNG_B64"/>
    </g>
  </g>
  <g id="maodie-static" style="display:none">
    <ellipse cx="600" cy="190" rx="34" ry="5" fill="#000" opacity="0.16"/>
    <image x="544" y="0" width="112" height="192"
      preserveAspectRatio="xMidYMax meet"
      image-rendering="pixelated"
      href="data:image/png;base64,$PNG_B64"/>
  </g>
</svg>
SVG
