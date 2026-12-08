"""Project immutable decoded texture pages onto the actual delivery frame set."""

from collections import defaultdict
from hashlib import sha256
from io import BytesIO
import json
import math
from pathlib import Path
import sys

import numpy as np
from PIL import Image

from ..runtime import Task, run_graph
from .compiler import publish_bytes
from .packing import shelf_layout


def compact_page(image, request, destination, source_bytes):
    sx, sy = request["atlasWidth"] / image.width, request["atlasHeight"] / image.height
    # Retain the original packing's two-texel sampling neighborhood. Each
    # patch includes adjacent source pixels, not newly synthesized gutters.
    slots = {}
    for slot, (x, y, w, h, tx, ty) in request["cells"].items():
        left, top = round((x - tx) / sx), round((y - ty) / sy)
        right, bottom = left + round(w / sx), top + round(h / sy)
        box = (max(0, left - 2), max(0, top - 2),
               min(image.width, right + 2), min(image.height, bottom + 2))
        slots[slot] = box
    boxes = list(dict.fromkeys(slots.values()))
    x = min(box[0] for box in boxes)
    y = min(box[1] for box in boxes)
    X = max(box[2] for box in boxes)
    Y = max(box[3] for box in boxes)
    original_area = image.width * image.height
    best = ((X - x) * (Y - y), (X - x, Y - y),
            [(box[0] - x, box[1] - y) for box in boxes], (x, y, X, Y))
    # The same shelf-packing primitive used by the physical encoder also
    # packs selected decoded cells. No rate-distortion search is repeated.
    sizes = [(b[2] - b[0] + 4, b[3] - b[1] + 4) for b in boxes]
    total = sum(w * h for w, h in sizes)
    # Nonoverlapping padded rectangles cannot occupy less than their
    # combined area. Keep the direct crop when repacking cannot improve it.
    if total < best[0]:
        crops = [(0, 0, w - 4, h - 4) for w, h in sizes]
        longest = max(w for w, _ in sizes)
        ordered = sorted(range(len(sizes)), key=lambda i: (-sizes[i][1], -sizes[i][0], i))
        for width in sorted({longest, max(longest, math.ceil(math.sqrt(total))),
                             max(longest, image.width)}):
            for reuse in (False, True):
                w, h, placements = shelf_layout(sizes, crops, ordered, width, reuse)
                if w <= 16383 and h <= 16383 and w * h < best[0]:
                    best = (w * h, (w, h), [(p[4], p[5]) for p in placements], None)
    area, size, origins, crop = best
    if area >= original_area:
        return None
    if crop is not None:
        compact = image.crop(crop)
    else:
        compact = Image.new("RGBA", size)
        for box, origin in zip(boxes, origins):
            # Preserve clamp-to-edge sampling when a source patch touches
            # the original atlas boundary, rather than introducing black.
            patch = np.pad(np.asarray(image.crop(box)), ((2, 2), (2, 2), (0, 0)), mode="edge")
            compact.paste(Image.fromarray(patch), (origin[0] - 2, origin[1] - 2))
    stream = BytesIO()
    # Preserve alpha and visible RGB exactly. Fully transparent RGB has
    # no contribution in premultiplied compositing or texture interpolation.
    compact.save(stream, "WEBP", lossless=True, method=4, exact=False)
    data = stream.getvalue()
    if len(data) >= source_bytes:
        return None
    offsets = {
        box: [(box[0] - origin[0]) * sx, (box[1] - origin[1]) * sy]
        for box, origin in zip(boxes, origins)
    }
    name = "naiwa-texture-" + sha256(data).hexdigest() + ".webp"
    target = destination / name
    if not target.exists():
        publish_bytes(target, data)
    return {
        "texture": name, "width": size[0] * sx, "height": size[1] * sy,
        "offsets": {slot: offsets[box] for slot, box in slots.items()},
        "bytes": len(data), "sourceBytes": source_bytes,
        "pixels": area, "sourcePixels": original_area,
    }


def project(root, requests):
    destination = root / "assets" / "atelier"
    groups = defaultdict(list)
    for key, request in requests.items():
        groups[request["texture"]].append((key, request))

    def source_task(file, batch):
        source = destination / file
        with Image.open(source) as encoded:
            image = encoded.convert("RGBA")
        size = source.stat().st_size
        return {key: compact_page(image, request, destination, size) for key, request in batch}

    tasks = {}
    for file, batch in groups.items():
        with Image.open(destination / file) as source:
            footprint = source.width * source.height * 4
        tasks[file] = Task(
            lambda file=file, batch=batch: source_task(file, batch), memory=3 * footprint,
        )
    results = {key: value for batch in run_graph(tasks).values() for key, value in batch.items()}
    accepted = [value for value in results.values() if value is not None]
    print(json.dumps({
        "deliveryProjection": {"requested": len(requests), "accepted": len(accepted),
            "bytesSaved": sum(v["sourceBytes"] - v["bytes"] for v in accepted),
            "pixelsSaved": sum(v["sourcePixels"] - v["pixels"] for v in accepted)},
    }), file=sys.stderr, flush=True)
    return results


if __name__ == "__main__":
    json.dump(project(Path(sys.argv[1]), json.load(sys.stdin)), sys.stdout, separators=(",", ":"))
