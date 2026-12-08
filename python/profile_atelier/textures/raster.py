"""Choose static artwork lattices and codec rate at the authored screen footprint."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
import json
import hashlib
import math
import os
import sys

import cv2
import numpy as np
from PIL import Image

directory = Path(sys.argv[1])
requests = json.loads(sys.argv[2])
# The motion compiler uses 255 / 15 / 4 as its display-domain noise scale.
# Static line art has no temporal masking; its global budget is half that.
noise = 255 / 15 / 4
cv2.setNumThreads(1)


def fit(shape, box):
    scale = min(box[0] / shape[0], box[1] / shape[1])
    return tuple(max(1, round(v * scale)) for v in shape)


def resample(image, size):
    return image if image.size == size else image.resize(size, Image.Resampling.LANCZOS)


def appearance(image, size):
    data = np.asarray(resample(image, size), dtype=np.float32)
    data[:, :, :3] *= data[:, :, 3:4] / 255
    return data


def choose(image, boxes, metadata):
    displays = sorted({fit(image.size, box) for box in boxes}, key=lambda s: s[0] * s[1])
    references = []
    for size in displays:
        data = appearance(image, size)
        # Exclude empty transparent margins, but keep edges and all visible
        # detail in the error domain. Local energy also protects thin lines.
        ys, xs = np.nonzero(data[:, :, 3] > 0)
        if len(xs):
            crop = (slice(max(0, ys.min() - 1), ys.max() + 2),
                    slice(max(0, xs.min() - 1), xs.max() + 2))
        else:
            crop = (slice(None), slice(None))
        references.append((size, data[crop], crop))

    def acceptable(candidate):
        for size, reference, crop in references:
            error = (appearance(candidate, size)[crop] - reference) ** 2
            if float(np.max(error.mean(axis=(0, 1)))) > (noise / 2) ** 2:
                return False
            # Screen-local error, not an average diluted by large backgrounds.
            local = cv2.boxFilter(error, -1, (8, 8), normalize=True)
            if float(local.max()) > (2 * noise) ** 2:
                return False
        return True

    def encode(candidate, quality=None):
        buffer = BytesIO()
        options = {"lossless": True, "method": 6} if quality is None else {
            "quality": quality, "alpha_quality": 100, "method": 4,
        }
        candidate.save(buffer, "WEBP", exact=False, **options, **metadata)
        return buffer.getvalue()

    # Native lossless is the visible-pixel baseline. No source is discarded.
    baseline = encode(image)
    best = (4 * math.ceil(len(baseline) / 3) + 4 * image.width * image.height,
            len(baseline), image.width * image.height, baseline)
    if not references:
        return baseline, image.size

    # Bound the search by the largest actual painted footprint. Every
    # accepted lattice is compared at all authored viewing sizes.
    axis = max(image.size)
    projected = min(axis, max(max(size) for size in displays))
    memo = {axis: image}

    def lattice(samples):
        if samples not in memo:
            memo[samples] = resample(image, fit(image.size, (samples, samples)))
        return memo[samples]

    hi = projected if acceptable(lattice(projected)) else axis
    lo = 0
    while hi - lo > 1:
        middle = (hi + lo) // 2
        if acceptable(lattice(middle)):
            hi = middle
        else:
            lo = middle
    selected_size = image.size
    # Joint rate selection on the minimum feasible grid, full projected
    # grid and native source. A codec candidate is tested after decoding.
    for samples in sorted({hi, projected, axis}):
        candidate = lattice(samples)
        if not acceptable(candidate):
            continue
        for quality in (None, 80, 90, 95):
            data = encode(candidate, quality)
            pixels = candidate.width * candidate.height
            score = (4 * math.ceil(len(data) / 3) + 4 * pixels, len(data), pixels)
            if score >= best[:3] or len(data) > len(baseline):
                continue
            with Image.open(BytesIO(data)) as decoded:
                if acceptable(decoded.convert("RGBA")):
                    best = (*score, data)
                    selected_size = candidate.size
    return best[3], selected_size


def encode(item):
    keys, name, boxes = item
    source = directory / name
    with Image.open(source) as original:
        image = original.convert("RGBA")
        metadata = ({"icc_profile": original.info["icc_profile"]}
                    if original.info.get("icc_profile") else {})
    payload, size = choose(image, boxes, metadata)
    if len(payload) < source.stat().st_size:
        target = directory / ("artwork-raster-" + hashlib.sha256(payload).hexdigest() + ".webp")
        target.write_bytes(payload)
        result = {"file": target.name, "mime": "image/webp",
                  "sourcePixels": image.width * image.height,
                  "deliveryPixels": size[0] * size[1], "deliverySize": size}
    else:
        result = {"file": source.name, "mime": "image/png",
                  "sourcePixels": image.width * image.height,
                  "deliveryPixels": image.width * image.height, "deliverySize": image.size}
    return {key: result if result["mime"] != "image/png" else
            {**result, "file": requests[key]["name"]} for key in keys}


# Single-flight over the actual source bytes and projection, not its locale
# or theme name. Identical masters need not repeat the expensive search.
groups = {}
digests = {}
for key, request in requests.items():
    name, boxes = request["name"], request["boxes"]
    if name not in digests:
        digests[name] = hashlib.sha256((directory / name).read_bytes()).digest()
    identity = (digests[name], tuple(map(tuple, boxes)))
    if identity not in groups:
        groups[identity] = ([], name, boxes)
    groups[identity][0].append(key)

result = {}
if groups:
    workers = min(len(groups), len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else (os.cpu_count() or 1),
                  int(os.environ.get("PROFILE_CPU_SLOTS", os.cpu_count() or 1)))
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        for batch in pool.map(encode, groups.values()):
            result.update(batch)
print(json.dumps(result, separators=(",", ":")))
