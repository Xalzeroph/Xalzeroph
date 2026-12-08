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


def compact_page(dimensions, request, source_bytes, encode):
    width, height = dimensions
    sx, sy = request["atlasWidth"] / width, request["atlasHeight"] / height
    # Retain the original packing's two-texel sampling neighborhood. Each
    # patch includes adjacent source pixels, not newly synthesized gutters.
    slots = {}
    for slot, (x, y, w, h, tx, ty) in request["cells"].items():
        left, top = round((x - tx) / sx), round((y - ty) / sy)
        right, bottom = left + round(w / sx), top + round(h / sy)
        box = (max(0, left - 2), max(0, top - 2),
               min(width, right + 2), min(height, bottom + 2))
        slots[slot] = box
    boxes = list(dict.fromkeys(slots.values()))
    x = min(box[0] for box in boxes)
    y = min(box[1] for box in boxes)
    X = max(box[2] for box in boxes)
    Y = max(box[3] for box in boxes)
    original_area = width * height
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
        for limit in sorted({longest, max(longest, math.ceil(math.sqrt(total))),
                             max(longest, width)}):
            for reuse in (False, True):
                w, h, placements = shelf_layout(sizes, crops, ordered, limit, reuse)
                if w <= 16383 and h <= 16383 and w * h < best[0]:
                    best = (w * h, (w, h), [(p[4], p[5]) for p in placements], None)
    area, size, origins, crop = best
    if area >= original_area:
        return None
    encoding = encode(size, boxes, origins, crop)
    if encoding is None:
        return None
    name, encoded_bytes = encoding
    offsets = {
        box: [(box[0] - origin[0]) * sx, (box[1] - origin[1]) * sy]
        for box, origin in zip(boxes, origins)
    }
    return {
        "texture": name, "width": size[0] * sx, "height": size[1] * sy,
        "offsets": {slot: offsets[box] for slot, box in slots.items()},
        "bytes": encoded_bytes, "sourceBytes": source_bytes,
        "pixels": area, "sourcePixels": original_area,
    }


def project(root, requests):
    destination = root / "assets" / "atelier"
    groups = defaultdict(list)
    for key, request in requests.items():
        groups[request["texture"]].append((key, request))

    def source_task(source, dimensions, batch):
        source_bytes = source.stat().st_size
        image = None
        encodings = {}
        probes = 0

        def encode(size, boxes, origins, crop):
            nonlocal image, probes
            # Equivalent crop rectangles or packed placements share pixels,
            # irrespective of which logical frame subset requested them.
            key = (crop,) if crop is not None else (size, tuple(sorted(zip(boxes, origins))))
            if key in encodings:
                return encodings[key]
            probes += 1
            if image is None:
                with Image.open(source) as encoded:
                    image = encoded.convert("RGBA")
            if crop is not None:
                compact = image.crop(crop)
            else:
                compact = Image.new("RGBA", size)
                for box, origin in zip(boxes, origins):
                    # Retain clamp-to-edge sampling at source boundaries.
                    patch = np.pad(np.asarray(image.crop(box)), ((2, 2), (2, 2), (0, 0)), mode="edge")
                    compact.paste(Image.fromarray(patch), (origin[0] - 2, origin[1] - 2))
            stream = BytesIO()
            # Fully transparent RGB has no visible contribution.
            compact.save(stream, "WEBP", lossless=True, method=4, exact=False)
            data = stream.getvalue()
            result = None
            if len(data) < source_bytes:
                name = "naiwa-texture-" + sha256(data).hexdigest() + ".webp"
                target = destination / name
                if not target.exists():
                    publish_bytes(target, data)
                result = (name, len(data))
            encodings[key] = result
            return result

        results = {
            key: compact_page(dimensions, request, source_bytes, encode)
            for key, request in batch
        }
        return results, int(image is not None), probes

    tasks = {}
    for file, batch in groups.items():
        source = destination / file
        with Image.open(source) as header:
            dimensions = header.size
        footprint = dimensions[0] * dimensions[1] * 4
        tasks[file] = Task(
            lambda source=source, dimensions=dimensions, batch=batch:
                source_task(source, dimensions, batch),
            memory=3 * footprint,
        )
    completed = run_graph(tasks).values()
    results = {}
    decoded = encoded = 0
    for batch, decodes, probes in completed:
        results.update(batch)
        decoded += decodes
        encoded += probes
    accepted = [value for value in results.values() if value is not None]
    print(json.dumps({
        "deliveryProjection": {"requested": len(requests), "accepted": len(accepted),
            "sourcePages": len(groups), "decodedPages": decoded, "encodedLayouts": encoded,
            "bytesSaved": sum(v["sourceBytes"] - v["bytes"] for v in accepted),
            "pixelsSaved": sum(v["sourcePixels"] - v["pixels"] for v in accepted)},
    }), file=sys.stderr, flush=True)
    return results


if __name__ == "__main__":
    json.dump(project(Path(sys.argv[1]), json.load(sys.stdin)), sys.stdout, separators=(",", ":"))
