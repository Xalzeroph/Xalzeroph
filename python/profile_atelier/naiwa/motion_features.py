"""Extract contact-registered appearance descriptors and motion-adaptive frame knots."""

from pathlib import Path
from PIL import Image, ImageChops, ImageStat
import json, hashlib, base64
import argparse

p = argparse.ArgumentParser()
p.add_argument("assets", type=Path)
a = p.parse_args()
root = a.assets
m = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
result = {
    "schema": 2,
    "featureSize": 288,
    "source": hashlib.sha256((root / "manifest.json").read_bytes()).hexdigest(),
    "clips": {},
}
atlases = {}


def feature(im):
    # Alpha-premultiplied luma and silhouette, registered in world coordinates.
    alpha = im.getchannel("A")
    lum = ImageChops.multiply(im.convert("L"), alpha)
    return [
        round(v / 17)
        for band in (alpha, lum)
        for v in band.resize((12, 12), Image.Resampling.BOX).get_flattened_data()
    ]


for name, c in m["clips"].items():
    if c["file"] not in atlases:
        atlases[c["file"]] = Image.open(root / c["file"]).convert("RGBA")
    atlas = atlases[c["file"]]
    imgs = {}
    for i in set(c["sequence"]):
        d = c["rasterScale"]
        w, h = c["w"] * d, c["h"] * d
        x = (i % c["columns"]) * w
        y = (i // c["columns"]) * h
        crop = atlas.crop((x, y, x + w, y + h)).resize((c["w"], c["h"]), Image.Resampling.LANCZOS)
        frame = Image.new("RGBA", (m["unit"] * 2, m["unit"] * 2))
        frame.paste(crop, (m["unit"] + c["x"], m["unit"] + c["y"]))
        alpha = frame.getchannel("A")
        rgb = Image.merge(
            "RGB", [ImageChops.multiply(ch, alpha) for ch in frame.convert("RGB").split()]
        )
        imgs[i] = (alpha, rgb, feature(frame))
    seq = c["sequence"]
    knots = [0]
    last = 0
    maxerr = 0
    # Never decimate the rapid gesture silhouette; only nearly identical
    # adjacent frames may share a texture sample. Bound held duration to 2 frames.
    for j in range(1, len(seq) - 1):
        aa, ar, _ = imgs[seq[last]]
        ba, br, _ = imgs[seq[j]]
        err = max(
            ImageStat.Stat(ImageChops.difference(aa, ba)).rms[0],
            *ImageStat.Stat(ImageChops.difference(ar, br)).rms,
        )
        maxalpha = ImageChops.difference(aa, ba).getextrema()[1]
        if j - last >= 2 or err > 0.85 or maxalpha > 16:
            knots.append(j)
            last = j
        else:
            maxerr = max(maxerr, err)
    if len(seq) > 1:
        knots.append(len(seq) - 1)
    packed = bytes(
        (f[j] << 4) | f[j + 1] for i in seq for f in [imgs[i][2]] for j in range(0, len(f), 2)
    )
    result["clips"][name] = {
        "knots": knots,
        "features": base64.b64encode(packed).decode("ascii"),
        "frames": len(seq),
        "maxHeldRms": round(maxerr, 4),
    }
    print(name, len(seq), len(knots), round(maxerr, 4), flush=True)
(root / "motion.json").write_text(
    json.dumps(result, separators=(",", ":")) + "\n", encoding="utf-8"
)
print(
    "frames",
    sum(v["frames"] for v in result["clips"].values()),
    "knots",
    sum(len(v["knots"]) for v in result["clips"].values()),
)
