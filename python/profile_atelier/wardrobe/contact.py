"""Extract native support coordinates once per content-addressed source atlas."""

import hashlib
import json
from pathlib import Path
import sys
from types import SimpleNamespace

from PIL import __version__ as pillow_version

from profile_atelier.wardrobe.native import read_native_frame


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
    )
    context = SimpleNamespace(root=root, sources={})
    result = {}
    for name, (clip, indices) in sources.items():
        digest = hashlib.sha256(recipe)
        with (root / "assets" / "naiwa" / name).open("rb") as source:
            digest.update(hashlib.file_digest(source, "sha256").digest())
        digest.update(json.dumps([clip, sorted(indices)], sort_keys=True).encode())
        target = cache / ("contact-" + digest.hexdigest() + ".json")
        if target.exists():
            result[name] = json.loads(target.read_text(encoding="utf-8"))
            continue
        support = {}
        density = clip["rasterScale"]
        for index in sorted(indices):
            alpha = read_native_frame(context, clip, index, density).getchannel("A")
            box = alpha.point(lambda value: 255 if value > 16 else 0).getbbox()
            support[index] = clip["y"] + box[3] / density if box else 0
        context.sources.clear()
        temporary = target.with_suffix(".tmp")
        temporary.write_text(json.dumps(support, separators=(",", ":")), encoding="utf-8")
        temporary.replace(target)
        result[name] = support
    return result


if __name__ == "__main__":
    json.dump(contacts(Path(sys.argv[1])), sys.stdout, separators=(",", ":"))
