"""Pipeline registered source batches into bounded parallel texture encoders."""

from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from collections import defaultdict
import hashlib
import json
import os
from pathlib import Path
import sys
from time import perf_counter

import cv2

from .context import WardrobeContext
from .encoding import encode_texture_request
from .frame_cache import restore_frame, store_frame
from .frames import frame_key, register_attached_frame, register_native_frame, render_pose_canvas
from .native import canonical_source_clips
from .tracking import prepare_shared_rigs, track_attachment_poses
from .types import TextureDemand, TextureMetadata, TextureRequest


def compile_requests(
    context: WardrobeContext, demand: TextureDemand
) -> dict[str, TextureMetadata | None]:
    batches: dict[str, list[tuple[str, TextureRequest]]] = {}
    for key, request in demand.items():
        c = context.clips[request["name"]]
        batches.setdefault(c["file"], []).append((key, request))
    canonical_clip_by_source = canonical_source_clips(context.clips)
    available = (
        len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity")
        else os.process_cpu_count() if hasattr(os, "process_cpu_count")
        else os.cpu_count()
    )
    workers = min(len(demand) or 1, available or 1)
    result: dict[str, TextureMetadata | None] = {}
    destination = context.root / "assets" / "atelier"
    frame_cache = context.root / ".cache" / "naiwa-frames"
    written: set[str] = set()
    pending = set()

    def harvest():
        done, _ = wait(pending, return_when=FIRST_COMPLETED)
        for future in done:
            pending.remove(future)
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

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for file, batch in batches.items():
            began = perf_counter()
            wanted = {}
            recipes = {}
            hits = 0
            rendered = 0
            original_size = (context.root / "assets/naiwa" / file).stat().st_size
            items = dict(batch)
            dependencies = {}
            consumers = defaultdict(list)
            unfinished = {}
            for request_id, request in batch:
                name, role = request["name"], request["role"]
                keys = [
                    frame_key(context, role, name, i, request["palette"])
                    for i in request["indices"]
                ]
                dependencies[request_id] = keys
                unique = set(keys)
                unfinished[request_id] = len(unique)
                for key in unique:
                    consumers[key].append(request_id)
                if role != "native":
                    recipes[role, tuple(request["palette"] or ())] = (
                        frame_cache / request["frameRecipe"]
                    )
            references = {key: len(users) for key, users in consumers.items()}

            def submit(request_id):
                request = items[request_id]
                keys = dependencies.pop(request_id)
                frames = [context.dressed[key] for key in keys]
                for key in set(keys):
                    references[key] -= 1
                    if references[key] == 0:
                        del context.dressed[key], references[key]
                if len(pending) >= workers:
                    harvest()
                pending.add(pool.submit(
                    encode_texture_request, (request_id, request), frames,
                    context.clips[request["name"]], original_size,
                ))

            def frame_ready(key):
                for request_id in consumers.pop(key):
                    unfinished[request_id] -= 1
                    if unfinished[request_id] == 0:
                        del unfinished[request_id]
                        submit(request_id)

            name = canonical_clip_by_source[file]
            for key in list(consumers):
                role, palette, _, i = key
                if role == "native":
                    register_native_frame(context, name, i, palette)
                    frame_ready(key)
                    continue
                frame = restore_frame(recipes[role, palette], i)
                if frame is None:
                    wanted.setdefault(i, set()).add((role, palette))
                else:
                    context.dressed[key] = frame
                    hits += 1
                    frame_ready(key)

            if wanted:
                prepare_shared_rigs(context, {file})
                for i, pose in track_attachment_poses(context, context.clips[name], wanted):
                    density = context.clips[name]["rasterScale"]
                    prepared = render_pose_canvas(context, context.clips[name], i, density)
                    frame, _, _ = prepared
                    pose["surfaces"] = {
                        name: cv2.resize(field, (frame.width, frame.height), interpolation=cv2.INTER_LINEAR)
                        for name, field in pose["surfaces"].items()
                    }
                    for role, palette in wanted[i]:
                        register_attached_frame(context, role, name, i, pose, palette, prepared)
                        key = frame_key(context, role, name, i, palette)
                        store_frame(recipes[role, palette], i, context.dressed[key])
                        rendered += 1
                        frame_ready(key)
            print(json.dumps({
                "naiwaSource": file, "frameHits": hits, "rendered": rendered,
                "sourceSeconds": round(perf_counter() - began, 3),
                "requests": len(batch),
            }), file=sys.stderr, flush=True)
            # Completed requests own their frame references independently.
            # No registered image survives its last consumer's submission.
            if unfinished:
                raise RuntimeError(f"Unresolved native frame dependencies for {file}: {list(unfinished)}")
            context.sources.pop(file, None)
        while pending:
            harvest()
    return result


def main() -> None:
    cv2.setNumThreads(1)
    context = WardrobeContext.load(Path(sys.argv[1]))
    demand: TextureDemand = json.load(sys.stdin)
    json.dump(compile_requests(context, demand), sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
