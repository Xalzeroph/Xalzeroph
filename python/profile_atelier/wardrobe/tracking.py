"""Sequence-level head tracking and local attachment registration."""

import math
from collections.abc import Iterator
import numpy as np
from .context import WardrobeContext
from .frames import render_pose_canvas
from .geometry import (
    measure_silhouette,
    locate_crown_contact,
    project_body_coordinates,
    locate_body_contact,
    locate_limb_contact,
)
from .optics import estimate_optical_flow, sample_field, image_gradient
from .types import AttachmentPose, SourceClip


def solve_head_path(geometries, pairs):
    # Global sequence-level tracking. Candidate emissions are constrained by
    # bidirectional optical flow, so a briefly occluded eye cannot send a hat
    # from the head to the back or feet.
    score = geometries[0]["scores"].copy()
    parents = []
    for k, (forward, backward) in enumerate(pairs, 1):
        a, b = geometries[k - 1], geometries[k]
        p, q = a["candidates"], b["candidates"]
        pred = p + np.stack([sample_field(forward, v) for v in p])
        rev = q + np.stack([sample_field(backward, v) for v in q])
        sigma = max(1.0, min(a["r"], b["r"]) / 4)
        err = ((pred[:, None, :] - q[None, :, :]) ** 2).sum(axis=2) + (
            (p[:, None, :] - rev[None, :, :]) ** 2
        ).sum(axis=2)
        transition = score[:, None] - err / (2 * sigma * sigma)
        parent = transition.argmax(axis=0)
        parents.append(parent)
        score = transition[parent, np.arange(len(q))] + b["scores"]
        score -= score.max()
    path = [int(score.argmax())]
    for parent in reversed(parents):
        path.append(int(parent[path[-1]]))
    return path[::-1]


def track_attachment_poses(
    context: WardrobeContext, c: SourceClip, wanted: dict[int, set[tuple[str, tuple[float, ...]]]]
) -> Iterator[tuple[int, AttachmentPose]]:
    # The tracked point follows a globally selected path through head
    # candidates. Register neighboring observations in current-frame
    # coordinates; do not transport a dense anatomical material field.
    sequence = list(dict.fromkeys(c["sequence"]))
    first = render_pose_canvas(context, c, sequence[0])[0]
    yy, xx = np.indices((first.height, first.width), dtype=np.float32)
    geometries = [
        measure_silhouette(render_pose_canvas(context, c, i)[0], xx, yy) for i in sequence
    ]
    requested_positions = {k for k, i in enumerate(sequence) if i in wanted}
    needed = {
        j for k in requested_positions for j in range(max(0, k - 1), min(len(sequence), k + 2))
    }
    # Viterbi consumes the full native sequence, but dense flow fields
    # are retained only where the requested contact neighborhood uses them.
    pairs = {}

    def correspondence():
        for k, (a, b) in enumerate(zip(geometries, geometries[1:])):
            pair = (
                estimate_optical_flow(a["gray"], b["gray"]),
                estimate_optical_flow(b["gray"], a["gray"]),
            )
            if k in needed or k + 1 in needed:
                pairs[k] = pair
            yield pair

    path = solve_head_path(geometries, correspondence())
    heads = [g["candidates"][p] for g, p in zip(geometries, path)]
    mounts = {
        role: {tuple(a["anchor"]) for a in spec["accessories"]}
        for role, spec in context.style["roles"].items()
    }
    # Stabilize the native head once, then register discrete body mounts
    # with bidirectional flow in neighboring frames. A rolling cache
    # retains only the local three-frame contact neighborhood.
    stabilized = {}
    for k in sorted(needed):
        g = geometries[k]
        raw = heads[k]
        radius = max(1.0, min(g["r"] * 0.57, float(sample_field(g["dist"], raw))))
        head = raw.copy()
        weight = 1.0
        for j, f in (
            (k - 1, pairs[k - 1][0] if k else None),
            (k + 1, pairs[k][1] if k + 1 < len(sequence) else None),
        ):
            if f is None:
                continue
            predicted = heads[j] + sample_field(f, heads[j])
            confidence = math.exp(-float(np.sum((predicted - raw) ** 2)) / (2 * radius**2))
            head += confidence * predicted
            weight += confidence
        head /= weight
        stabilized[k] = (head, max(1.0, min(g["r"] * 0.57, float(sample_field(g["dist"], head)))))
    for k in range(len(geometries)):
        if k not in needed:
            geometries[k] = None
    nearby = {}

    def raw_contact(k, mount):
        if k not in nearby:
            nearby[k] = [None, {}]
        cached = nearby[k]
        if mount in cached[1]:
            return cached[1][mount]
        g = geometries[k]
        head, radius = stabilized[k]
        if mount[0] == "head":
            anchor, axis = locate_crown_contact(g, head, radius, mount[1])
            value = (anchor, axis, radius)
        else:
            if cached[0] is None:
                cached[0] = project_body_coordinates(g, head, radius)
            chart = cached[0]
            value = (
                locate_body_contact(g, chart, mount[1], mount[2], radius)
                if mount[0] == "body"
                else locate_limb_contact(g, chart, mount[1], radius)
            )
        cached[1][mount] = value
        return value

    for k in sorted(requested_positions):
        i = sequence[k]
        for old in tuple(nearby):
            if old < k - 1:
                del nearby[old]
        g = geometries[k]
        head, radius = stabilized[k]
        requested = set().union(*(mounts[role] for role, _ in wanted[i]))
        contacts = {}
        for mount in sorted(requested):
            anchor, axis, r = raw_contact(k, mount)
            if mount[0] != "head":
                estimate = anchor.copy()
                weight = 1.0
                for j, f in (
                    (k - 1, pairs[k - 1][0] if k else None),
                    (k + 1, pairs[k][1] if k + 1 < len(sequence) else None),
                ):
                    if f is None:
                        continue
                    neighbor, _, _ = raw_contact(j, mount)
                    predicted = neighbor + sample_field(f, neighbor)
                    confidence = math.exp(-float(np.sum((predicted - anchor) ** 2)) / (2 * r * r))
                    estimate += confidence * predicted
                    weight += confidence
                estimate /= weight
                # Reproject to native foreground near the original mount,
                # rather than allowing temporal smoothing to detach it.
                points = nearby[k][0][0]
                error = ((points - estimate) ** 2).sum(axis=1)
                local = ((points - anchor) ** 2).sum(axis=1) <= r * r
                candidates = np.flatnonzero(local)
                if len(candidates):
                    anchor = points[candidates[np.argmin(error[candidates])]]
            contacts[mount] = (anchor, axis, r)
        _, axis = locate_crown_contact(g, head, radius)
        velocity = heads[min(k + 1, len(sequence) - 1)] - heads[max(0, k - 1)]
        tangent = np.array([axis[1], -axis[0]])
        sway = float(np.tanh(np.dot(velocity, tangent) / radius)) * min(1, k, len(sequence) - 1 - k)
        # Share native gradients and resolve illumination locally for
        # head, shoulder, flank and limb contacts.
        gx, gy = image_gradient(g["gray"] / 255.0)
        for mount, (anchor, normal, r) in contacts.items():
            px, py = anchor
            radius_px = max(1.0, r)
            x = max(0, math.floor(px - 2 * r))
            X = min(g["gray"].shape[1], math.ceil(px + 2 * r) + 1)
            y = max(0, math.floor(py - 2 * r))
            Y = min(g["gray"].shape[0], math.ceil(py + 2 * r) + 1)
            q = np.s_[y:Y, x:X]
            support = (
                np.exp(-((xx[q] - px) ** 2 + (yy[q] - py) ** 2) / radius_px**2) * g["alpha"][q]
            )
            direction = np.array([float((gx[q] * support).sum()), float((gy[q] * support).sum())])
            direction /= max(float(np.linalg.norm(direction)), 1e-6)
            contacts[mount] = (anchor, normal, r, direction)
        yield i, dict(contacts=contacts, head=head, radius=radius, sway=sway)
