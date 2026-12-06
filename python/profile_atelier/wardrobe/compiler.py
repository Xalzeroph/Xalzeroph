"""Compile requested wardrobe atlases and return their metadata on stdout."""

from concurrent.futures import ThreadPoolExecutor
from functools import partial
import hashlib
import json
import os
from pathlib import Path
import sys

import cv2

from .context import WardrobeContext
from .encoding import encode_texture_request
from .frames import materialize_registered_frame, render_pose_canvas
from .tracking import track_attachment_poses


def main() -> None:
    context = WardrobeContext.load(Path(sys.argv[1]))
    demand = json.load(sys.stdin)
    cv2.setNumThreads(1)
    batches = {}
    for key, request in demand.items():
        c = context.clips[request["name"]]
        batches.setdefault(c["file"], []).append((key, request))
    canonical = {}
    for name, c in context.clips.items():
        if c["file"] not in canonical or len(c["sequence"]) > len(
            context.clips[canonical[c["file"]]]["sequence"]
        ):
            canonical[c["file"]] = name
    workers = min(
        len(demand) or 1,
        os.process_cpu_count() if hasattr(os, "process_cpu_count") else os.cpu_count() or 1,
        int(os.environ.get("UV_THREADPOOL_SIZE", "4")),
    )
    result = {}
    destination = context.root / "assets" / "atelier"
    written = set()
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        for file, batch in batches.items():
            wanted = {}
            for _, request in batch:
                name, role = request["name"], request["role"]
                palette = tuple(request["palette"] or ())
                for i in request["indices"]:
                    if role == "native":
                        materialize_registered_frame(context, role, name, i, palette=palette)
                    else:
                        wanted.setdefault(i, set()).add((role, palette))
            name = canonical[file]
            if wanted:
                for i, pose in track_attachment_poses(context, context.clips[name], wanted):
                    density = context.clips[name]["rasterScale"]
                    frame, x, y = render_pose_canvas(context, context.clips[name], i, density)
                    prepared = (frame, x, y)
                    for role, palette in wanted[i]:
                        materialize_registered_frame(
                            context, role, name, i, pose, palette, prepared
                        )
            for key, metadata, data in pool.map(partial(encode_texture_request, context), batch):
                if metadata is not None:
                    name = "naiwa-texture-" + hashlib.sha256(data).hexdigest() + ".webp"
                    if name not in written:
                        target = destination / name
                        if not target.exists():
                            target.write_bytes(data)
                        written.add(name)
                    metadata["texture"] = name
                result[key] = metadata
            context.dressed.clear()
            context.sources.pop(file, None)
    json.dump(result, sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
