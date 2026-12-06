"""Compile requested wardrobe atlases and return their metadata on stdout."""

from concurrent.futures import ThreadPoolExecutor, as_completed
import hashlib
import json
import os
from collections import Counter
from pathlib import Path
import sys

import cv2

from .context import WardrobeContext
from .encoding import encode_texture_request
from .frames import register_attached_frame, register_native_frame, render_pose_canvas
from .tracking import prepare_shared_rigs, track_attachment_poses
from .types import TextureDemand, TextureMetadata, TextureRequest


def compile_requests(
    context: WardrobeContext, demand: TextureDemand
) -> dict[str, TextureMetadata | None]:
    """Register each source batch before starting its parallel encoders."""
    batches: dict[str, list[tuple[str, TextureRequest]]] = {}
    for key, request in demand.items():
        c = context.clips[request["name"]]
        batches.setdefault(c["file"], []).append((key, request))
    canonical_clip_by_source: dict[str, str] = {}
    for name, c in context.clips.items():
        if c["file"] not in canonical_clip_by_source or len(c["sequence"]) > len(
            context.clips[canonical_clip_by_source[c["file"]]]["sequence"]
        ):
            canonical_clip_by_source[c["file"]] = name
    prepare_shared_rigs(
        context,
        {file for file, batch in batches.items() if any(
            request["role"] != "native" for _, request in batch
        )},
    )
    workers = min(
        len(demand) or 1,
        os.process_cpu_count() if hasattr(os, "process_cpu_count") else os.cpu_count() or 1,
        int(os.environ.get("UV_THREADPOOL_SIZE", "4")),
    )
    result: dict[str, TextureMetadata | None] = {}
    destination = context.root / "assets" / "atelier"
    written: set[str] = set()
    with ThreadPoolExecutor(max_workers=max(1, workers)) as pool:
        for file, batch in batches.items():
            wanted: dict[int, set[tuple[str, tuple[float, ...]]]] = {}
            for _, request in batch:
                name, role = request["name"], request["role"]
                palette = tuple(request["palette"] or ())
                for i in request["indices"]:
                    if role == "native":
                        register_native_frame(context, name, i, palette)
                    else:
                        wanted.setdefault(i, set()).add((role, palette))
            # Each materialized frame has a single owner. Release it
            # after the last consumer's encoding finishes.
            remaining = Counter(
                (request["role"], tuple(request["palette"] or ()), file, i)
                for _, request in batch for i in request["indices"]
            )
            name = canonical_clip_by_source[file]
            if wanted:
                for i, pose in track_attachment_poses(context, context.clips[name], wanted):
                    density = context.clips[name]["rasterScale"]
                    frame, x, y = render_pose_canvas(context, context.clips[name], i, density)
                    prepared = (frame, x, y)
                    pose["surfaces"] = {
                        name: cv2.resize(field, (frame.width, frame.height), interpolation=cv2.INTER_LINEAR)
                        for name, field in pose["surfaces"].items()
                    }
                    for role, palette in wanted[i]:
                        register_attached_frame(context, role, name, i, pose, palette, prepared)
            pending = {
                pool.submit(encode_texture_request, context, item): item[1]
                for item in batch
            }
            for future in as_completed(pending):
                request = pending.pop(future)
                key, metadata, data = future.result()
                if metadata is not None:
                    texture_name = "naiwa-texture-" + hashlib.sha256(data).hexdigest() + ".webp"
                    if texture_name not in written:
                        target = destination / texture_name
                        if not target.exists():
                            target.write_bytes(data)
                        written.add(texture_name)
                    metadata["texture"] = texture_name
                result[key] = metadata
                role, palette = request["role"], tuple(request["palette"] or ())
                for i in request["indices"]:
                    frame = (role, palette, file, i)
                    remaining[frame] -= 1
                    if not remaining[frame]:
                        del context.dressed[frame]
                        del remaining[frame]
            context.dressed.clear()
            context.sources.pop(file, None)
    return result


def main() -> None:
    cv2.setNumThreads(1)
    context = WardrobeContext.load(Path(sys.argv[1]))
    demand: TextureDemand = json.load(sys.stdin)
    json.dump(compile_requests(context, demand), sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
