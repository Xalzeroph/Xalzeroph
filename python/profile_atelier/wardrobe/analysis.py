"""Content-addressed native image analysis, independent of the wardrobe."""

import hashlib
import json
from pathlib import Path

import numpy as np
import cv2
from PIL import __version__ as pillow_version

from .frames import read_native_frame
from .geometry import measure_silhouette
from .optics import estimate_optical_flow


def analyze_source(context, clip, sequence, xx, yy):
    root = context.root / ".cache" / "naiwa"
    root.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    with (context.root / "assets" / "naiwa" / clip["file"]).open("rb") as source:
        digest.update(hashlib.file_digest(source, "sha256").digest())
    for module in ("analysis.py", "geometry.py", "optics.py", "frames.py"):
        digest.update(Path(__file__).with_name(module).read_bytes())
    digest.update(json.dumps(
        [clip, sequence, np.__version__, cv2.__version__, pillow_version], sort_keys=True
    ).encode())
    path = root / (digest.hexdigest() + ".npz")
    if path.exists():
        with np.load(path, allow_pickle=False) as data:
            keys = [name for name in data.files if name not in {"forward", "backward"}]
            fields = {name: data[name] for name in keys}
            geometries = [
                {name: value[k] for name, value in fields.items()}
                for k in range(len(sequence))
            ]
            pairs = list(zip(data["forward"], data["backward"]))
        return geometries, pairs

    geometries = [
        measure_silhouette(read_native_frame(context, clip, i, 1), xx, yy)
        for i in sequence
    ]
    pairs = [
        (
            estimate_optical_flow(a["gray"], b["gray"]),
            estimate_optical_flow(b["gray"], a["gray"]),
        )
        for a, b in zip(geometries, geometries[1:])
    ]
    fields = {
        name: np.asarray([g[name] for g in geometries])
        for name in geometries[0]
    }
    forward, backward = zip(*pairs) if pairs else ((), ())
    temporary = path.with_suffix(".tmp")
    with temporary.open("wb") as output:
        np.savez_compressed(output, **fields, forward=forward, backward=backward)
    temporary.replace(path)
    return geometries, pairs
