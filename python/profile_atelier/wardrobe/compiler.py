"""Compile registered source batches through a cooperative worker pool."""

from collections import defaultdict
from dataclasses import replace
import hashlib
from heapq import nlargest
import json
import math
import os
from pathlib import Path
import tempfile
import sys
from threading import Lock
from time import perf_counter

import cv2
import numpy as np

from ..runtime import WorkPool, memory_capacity, worker_capacity
from .context import WardrobeContext
from .encoding import encode_texture_request
from .frame_cache import restore_frame, store_frame
from .frames import frame_key, render_attached_frame, register_native_frame, render_pose_canvas
from .materials import prepare_body
from .native import canonical_source_clips
from .pipeline import run_pipeline
from .probe_cache import ProbeCache
from .tracking import prepare_shared_rigs, track_attachment_poses
from .types import TextureDemand, TextureMetadata, TextureRequest


def source_workload(context, clip, batch, workers):
    # Reserve the source atlas, worst-case registered cells and encoder
    # working rasters. The estimate is an admission cost, not an RSS limit.
    native = clip["w"] * clip["h"] * clip["rasterScale"]**2 * 4
    atlas = native * clip["columns"] * clip["rows"]
    width, height = clip["w"] + 2 * context.pad, clip["h"] + 2 * context.pad
    canvas = width * height * clip["rasterScale"]**2 * 4
    distinct = {
        (request["role"], tuple(request["palette"] or ()), index)
        for _, request in batch for index in request["indices"]
    }
    displayed = [
        math.ceil(width * request["pixelNeed"]) * math.ceil(height * request["pixelNeed"]) * 4
        for _, request in batch
    ]
    # A probe working set must cover the concurrently encoded pages, not
    # just a single source atlas. Reserve native crops, resamples and display
    # rasters together with the existing source-level admission accounting.
    probe_budget = max(atlas, sum(nlargest(workers, (
        len(request["indices"]) * (2 * canvas + display)
        for (_, request), display in zip(batch, displayed)
    ))))
    registration = len(distinct) * canvas
    analysis = len(clip["sequence"]) * clip["w"] * clip["h"] * (2 + 7 * 4)
    encoding = [
        len(request["indices"]) * (3 * canvas + display)
        for (_, request), display in zip(batch, displayed)
    ]
    # Ready requests reference registered cells already accounted for above.
    # Only running encoders allocate private working rasters. The shared
    # pool can run at most this many, regardless of the queue length.
    # Candidate branches may occupy additional idle slots on the same source.
    concurrent_encoding = sum(nlargest(workers, (size for size in encoding for _ in range(3))))
    return (
        registration + analysis + atlas + probe_budget + concurrent_encoding,
        probe_budget, sum(encoding),
    )


def source_requests(context, file, batch, name, probes, ensure_rigs, pool):
    """Yield encoding work as its unique registered frame dependencies resolve."""
    context = replace(context, sources={}, dressed={})
    began = perf_counter()
    frame_cache = context.root / ".cache" / "naiwa-frames"
    original_size = (context.root / "assets" / "naiwa" / file).stat().st_size
    wanted = {}
    recipes = {}
    hits = 0
    rendered = 0
    items = dict(batch)
    dependencies = {}
    consumers = defaultdict(list)
    unfinished = {}
    ready = []
    for request_id, request in batch:
        role = request["role"]
        keys = [
            frame_key(context, role, request["name"], index, request["palette"])
            for index in request["indices"]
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

    def frame_ready(key):
        for request_id in consumers.pop(key):
            unfinished[request_id] -= 1
            if unfinished[request_id]:
                continue
            del unfinished[request_id]
            request = items[request_id]
            keys = dependencies.pop(request_id)
            frames = [context.dressed[key] for key in keys]
            for used in set(keys):
                references[used] -= 1
                if references[used] == 0:
                    del context.dressed[used], references[used]
            ready.append((
                (request_id, request), frames,
                context.clips[request["name"]], original_size, probes,
            ))

    for key in list(consumers):
        role, palette, _, index = key
        if role == "native":
            register_native_frame(context, name, index, palette)
        else:
            frame = restore_frame(recipes[role, palette], index)
            if frame is None:
                wanted.setdefault(index, set()).add((role, palette))
                continue
            context.dressed[key] = frame
            hits += 1
        frame_ready(key)
        yield from ready
        ready.clear()

    if wanted:
        ensure_rigs(file)
        clip = context.clips[name]
        for index, pose in track_attachment_poses(context, clip, wanted, pool):
            density = clip["rasterScale"]
            prepared = render_pose_canvas(context, clip, index, density)
            frame, _, _ = prepared
            # One native multichannel interpolation for all anatomical depth fields.
            fields = pose["surfaces"]
            stacked = np.stack(tuple(fields.values()), axis=-1)
            resized = cv2.resize(
                stacked, (frame.width, frame.height), interpolation=cv2.INTER_LINEAR,
            ).transpose(2, 0, 1).copy()
            pose["surfaces"] = dict(zip(fields, resized))
            body = prepare_body(frame)
            def dress(appearance):
                role, palette = appearance
                frame = render_attached_frame(context, role, name, pose, palette, prepared, body)
                store_frame(recipes[role, palette], index, frame)
                return role, palette, frame

            # The base and pose tensors are immutable for the entire batch.
            # Role-specific rasterization remains independent; registration
            # and dependency release have a single owner.
            for role, palette, frame in pool.map(dress, sorted(wanted[index])):
                key = frame_key(context, role, name, index, palette)
                context.dressed[key] = frame
                rendered += 1
                frame_ready(key)
                yield from ready
                ready.clear()
    if unfinished:
        raise RuntimeError(f"Unresolved native frame dependencies for {file}: {list(unfinished)}")
    context.sources.clear()
    print(json.dumps({
        "naiwaSource": file, "frameHits": hits, "rendered": rendered,
        "sourceWallSeconds": round(perf_counter() - began, 3),
        "requests": len(batch),
    }), file=sys.stderr, flush=True)


def publish_bytes(target, data):
    # Concurrent encoders may produce the same immutable bytes. Each
    # writer owns its temporary path; the visible artifact is always complete.
    fd, name = tempfile.mkstemp(dir=target.parent, prefix="." + target.name + ".")
    temporary = Path(name)
    try:
        with os.fdopen(fd, "wb") as output:
            output.write(data)
        temporary.replace(target)
    finally:
        temporary.unlink(missing_ok=True)


def persist_delivery(destination, cache, key, metadata, data):
    if metadata is not None:
        name = "naiwa-texture-" + hashlib.sha256(data).hexdigest() + ".webp"
        target = destination / name
        if not target.exists():
            publish_bytes(target, data)
        saved = cache / name
        if not saved.exists():
            try:
                os.link(target, saved)
            except FileExistsError:
                pass
            except OSError:
                publish_bytes(saved, data)
        metadata["texture"] = name
    entry = cache / f"recipe-{key}.json"
    publish_bytes(entry, json.dumps(metadata, separators=(",", ":")).encode())


def compile_requests(
    context: WardrobeContext, demand: TextureDemand
) -> dict[str, TextureMetadata | None]:
    batches = {}
    for key, request in demand.items():
        file = context.clips[request["name"]]["file"]
        page = (request["role"], tuple(request["palette"] or ()), tuple(request["indices"]))
        # Adjacent display lattices share the physical crop and encoder probes.
        # Preserve arrival order between distinct physical page families.
        batches.setdefault(file, {}).setdefault(page, []).append((key, request))
    canonical = canonical_source_clips(context.clips)
    workers = worker_capacity()
    budget = memory_capacity()
    rig_lock = Lock()

    def ensure_rigs(file):
        # Canonical cross-source boundaries have one owner. Other workers
        # register against the same immutable completed boundary rig.
        with rig_lock:
            prepare_shared_rigs(context, {file})

    with WorkPool(workers) as pool:
        plans = []
        probe_reports = {}
        for file, pages in batches.items():
            batch = [item for variants in pages.values() for item in variants]
            name = canonical[file]
            memory, probe_budget, cost = source_workload(context, context.clips[name], batch, workers)
            probes = ProbeCache(probe_budget, report=probe_reports, source=file)
            plans.append((cost, memory, source_requests(
                context, file, batch, name, probes, ensure_rigs, pool,
            )))
        plans.sort(key=lambda plan: plan[0], reverse=True)
        print(json.dumps({
            "naiwaWorkers": workers, "sources": len(plans),
            "memoryAdmissionBytes": budget if math.isfinite(budget) else None,
            "sourceReservationBytes": [memory for _, memory, _ in plans],
        }), file=sys.stderr, flush=True)
        destination = context.root / "assets" / "atelier"
        cache = context.root / ".cache" / "naiwa-delivery"
        cache.mkdir(parents=True, exist_ok=True)
        result: dict[str, TextureMetadata | None] = {}
        encoding_seconds = 0.0

        def encode(task):
            started = perf_counter()
            key, metadata, data = encode_texture_request(*task, pool)
            seconds = perf_counter() - started
            persist_delivery(destination, cache, key, metadata, data)
            return key, metadata, seconds

        for key, metadata, seconds in run_pipeline(
            [(memory, source) for _, memory, source in plans],
            encode, pool, budget,
        ):
            encoding_seconds += seconds
            result[key] = metadata
    print(json.dumps({
        "naiwaEncodingTaskSeconds": round(encoding_seconds, 3),
        "naiwaProbeStats": probe_reports,
    }), file=sys.stderr, flush=True)
    return result


def main() -> None:
    cv2.setNumThreads(1)
    context = WardrobeContext.load(Path(sys.argv[1]))
    demand: TextureDemand = json.load(sys.stdin)
    json.dump(compile_requests(context, demand), sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main()
