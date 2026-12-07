"""Extract occupied native frame bounds once per content-addressed source atlas."""

import hashlib
import json
from pathlib import Path
import sys
from types import SimpleNamespace

import numpy as np
from PIL import __version__ as pillow_version

from .native import read_native_frame


def contacts(root):
    manifest = json.loads((root / "assets/naiwa/manifest.json").read_text(encoding="utf-8"))
    sources = {}
    for clip in manifest["clips"].values():
        owner, indices = sources.setdefault(clip["file"], (clip, set()))
        indices.update(clip["sequence"])

    cache = root / ".cache" / "naiwa"
    cache.mkdir(parents=True, exist_ok=True)
    recipe = (
        Path(__file__).read_bytes()
        + Path(__file__).with_name("native.py").read_bytes()
        + pillow_version.encode()
        + np.__version__.encode()
    )
    context = SimpleNamespace(root=root, sources={})
    result = {}
    opacity = [255 if value > 16 else 0 for value in range(256)]
    for name, (clip, indices) in sources.items():
        digest = hashlib.sha256(recipe)
        with (root / "assets" / "naiwa" / name).open("rb") as source:
            digest.update(hashlib.file_digest(source, "sha256").digest())
        indices = sorted(indices)
        digest.update(json.dumps([clip, indices], sort_keys=True).encode())
        target = cache / ("contact-" + digest.hexdigest() + ".json")
        if target.exists():
            result[name] = json.loads(target.read_text(encoding="utf-8"))
            continue
        support = {}
        density = clip["rasterScale"]
        for index in indices:
            alpha = read_native_frame(context, clip, index, density).getchannel("A")
            box = alpha.point(opacity).getbbox()
            bounds = [
                origin + coordinate / density
                for origin, coordinate in zip(
                    (clip["x"], clip["y"], clip["x"], clip["y"]),
                    box or (0, 0, 0, 0),
                )
            ]
            # Weight the lower-body mass more strongly near the support plane.
            if box:
                mass = np.asarray(alpha.crop(box), dtype=np.float64)
                mass[mass <= 16] = 0
                height = mass.shape[0]
                depth = (height - np.arange(height, dtype=np.float64) - 0.5) / height
                weights = np.einsum("i,ij->j", np.exp(-4 * depth), mass)
                x = (np.arange(mass.shape[1], dtype=np.float64) + 0.5) / density + bounds[0]
                center = float(weights @ x / weights.sum())
                spread = float(np.sqrt(weights @ (x - center) ** 2 / weights.sum()))
                elevation = float(depth @ mass.sum(axis=1) / mass.sum()) * height / density
            else:
                center = spread = elevation = 0.0
            support[index] = {
                "bounds": bounds,
                "shadow": [round(center, 5), round(spread, 5), round(elevation, 5)],
            }
        context.sources.clear()
        temporary = target.with_suffix(".tmp")
        temporary.write_text(json.dumps(support, separators=(",", ":")), encoding="utf-8")
        temporary.replace(target)
        result[name] = support
    return result


if __name__ == "__main__":
    json.dump(contacts(Path(sys.argv[1])), sys.stdout, separators=(",", ":"))
