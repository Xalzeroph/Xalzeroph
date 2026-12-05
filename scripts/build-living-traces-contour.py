"""Trace the side-eye reference into compact, closed cubic parameter curves.
Input is an explicitly supplied reference, never an external runtime dependency.
"""
import hashlib
import json
import sys
from pathlib import Path
import cv2
import numpy as np

def trace(source, target):
    raw = Path(source).read_bytes()
    image = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    lab = cv2.cvtColor(image, cv2.COLOR_BGR2LAB)
    hsv = cv2.cvtColor(image, cv2.COLOR_BGR2HSV)
    sat = hsv[:, :, 1]
    _, binary = cv2.threshold(sat, 0, 255, cv2.THRESH_BINARY | cv2.THRESH_OTSU)
    components, labels, stats, _ = cv2.connectedComponentsWithStats(binary)
    largest = 1 + np.argmax(stats[1:, cv2.CC_STAT_AREA])
    mask = np.uint8(labels == largest) * 255
    outline = max(cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_NONE)[0], key=cv2.contourArea)
    cv2.drawContours(mask, [outline], -1, 255, cv2.FILLED)
    x, y, w, h = cv2.boundingRect(outline)
    scale = 1000 / h
    tolerance = max(1, h / 1000)
    def path(c):
        p = cv2.approxPolyDP(c, tolerance, True).reshape(-1, 2)
        p = (p - [x, y]) * scale
        if len(p) < 3:
            return ""
        def fmt(q):
            return " ".join(f"{v:.1f}".rstrip("0").rstrip(".") for v in q)
        d = "M" + fmt(p[0])
        for i, a in enumerate(p):
            z, b, n = p[(i-1)%len(p)], p[(i+1)%len(p)], p[(i+2)%len(p)]
            d += "C" + fmt(a+(b-z)/6) + " " + fmt(b-(n-a)/6) + " " + fmt(b)
        return d + "Z"
    def layers(binary):
        binary = np.uint8(binary & (mask > 0)) * 255
        cs = cv2.findContours(binary, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
        return [q for c in cs if cv2.contourArea(c) * scale**2 > 16 and (q := path(c))]
    light = lab[:, :, 0]
    # Quantile isolines capture the belly, arms and shading without hand-picked landmarks.
    vals = light[mask > 0]
    iso = [layers(light < q) for q in np.unique(np.quantile(vals, [.22, .42, .62, .82]).astype(np.uint8))]
    dark = layers(light < np.quantile(vals, .075))
    b,g,r = cv2.split(image.astype(np.int16))
    green = layers((g > r) & (g > b))
    result = dict(source="https://github.com/musemantic/NaiLoong/blob/a7b1122cbccbb16e5f47e3f49742cad3d59bd161/assets/memes/naiwa_0140.jpg",
                  sourceSha256=hashlib.sha256(raw).hexdigest(), rights="Underlying character and source media rights unverified.",
                  width=round(w*scale,3), height=1000, outline=path(outline), isolines=iso, dark=dark, green=green)
    Path(target).write_text(json.dumps(result, separators=(",", ":"))+"\n", encoding="utf-8")
    print(json.dumps({k:result[k] for k in ("width","height","sourceSha256")}),"paths",sum(map(len,iso))+len(dark)+len(green))
if __name__ == "__main__":
    trace(*sys.argv[1:])
