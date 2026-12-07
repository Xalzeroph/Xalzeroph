"""Content-addressed native image analysis, independent of the wardrobe."""

import hashlib
import json
from pathlib import Path

import numpy as np
import cv2
from PIL import __version__ as pillow_version

from .native import read_native_frame
from .geometry import measure_silhouette
from .optics import estimate_optical_flow


def analyze_source(context, clip, sequence, xx, yy, pool):
    root = context.root / ".cache" / "naiwa"
    root.mkdir(parents=True, exist_ok=True)
    digest = hashlib.sha256()
    with (context.root / "assets" / "naiwa" / clip["file"]).open("rb") as source:
        digest.update(hashlib.file_digest(source, "sha256").digest())
    for module in ("analysis.py", "geometry.py", "optics.py", "native.py"):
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

    # Decode the immutable atlas once before independent native frame jobs.
    first = read_native_frame(context, clip, sequence[0], 1)
    geometries = [measure_silhouette(first, xx, yy), *pool.map(
        lambda i: measure_silhouette(read_native_frame(context, clip, i, 1), xx, yy),
        sequence[1:],
    )]
    # Optical flow is a pure function of the two grayscale rasters.
    # Repeated or reversed frame pairs share their physical result.
    gray_ids = {}
    gray = []
    sequence_ids = []
    for geometry in geometries:
        image = geometry["gray"]
        identity = image.tobytes()
        if identity not in gray_ids:
            gray_ids[identity] = len(gray)
            gray.append(image)
        sequence_ids.append(gray_ids[identity])
    edges = list(zip(sequence_ids, sequence_ids[1:]))
    directed = list(dict.fromkeys(edge for a, b in edges for edge in ((a, b), (b, a))))
    flows = dict(zip(directed, pool.map(
        lambda edge: estimate_optical_flow(gray[edge[0]], gray[edge[1]]), directed,
    )))
    pairs = [(flows[a, b], flows[b, a]) for a, b in edges]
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
