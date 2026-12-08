"""Encode delivery rasters without changing the source scene or visible pixels."""

from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
import json
import sys

from PIL import Image

directory = Path(sys.argv[1])


def encode(name):
    source = directory / name
    with Image.open(source) as original:
        image = original.convert("RGBA")
        metadata = (
            {"icc_profile": original.info["icc_profile"]}
            if original.info.get("icc_profile")
            else {}
        )
        output = BytesIO()
        # Fully transparent RGB has no contribution to premultiplied compositing.
        image.save(output, "WEBP", lossless=True, method=6, exact=False, **metadata)
    payload = output.getvalue()
    target = source.with_suffix(".webp")
    if len(payload) < source.stat().st_size:
        target.write_bytes(payload)
        return name, {"file": target.name, "mime": "image/webp"}
    target.unlink(missing_ok=True)
    return name, {"file": source.name, "mime": "image/png"}


with ThreadPoolExecutor() as pool:
    print(json.dumps(dict(pool.map(encode, sys.argv[2:])), separators=(",", ":")))
