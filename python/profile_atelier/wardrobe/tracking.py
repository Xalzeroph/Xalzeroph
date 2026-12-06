"""Sequence-level head tracking and local attachment registration."""

import math
from collections.abc import Iterator
import numpy as np
from .context import WardrobeContext
from .frames import read_native_frame
from .geometry import (
    measure_silhouette,
    locate_crown_contact,
    project_body_coordinates,
    locate_body_contact,
    locate_limb_contact,
    anatomical_surfaces,
)
from .optics import estimate_optical_flow, sample_field, sample_fields, image_gradient, local_rigid_motion
from .types import AttachmentPose, SourceClip


def solve_head_path(geometries, pairs, pinned):
    # Global sequence-level tracking. Candidate emissions are constrained by
    # bidirectional optical flow, so a briefly occluded eye cannot send a hat
    # from the head to the back or feet.
    score = geometries[0]["scores"].copy()
    if 0 in pinned:
        best = int(score.argmax())
        score[:] = -np.inf
        score[best] = 0.0
    parents = []
    for k, (forward, backward) in enumerate(pairs, 1):
        a, b = geometries[k - 1], geometries[k]
        p, q = a["candidates"], b["candidates"]
        pred = p + sample_fields(forward, p)
        rev = q + sample_fields(backward, q)
        sigma = max(1.0, min(a["r"], b["r"]) / 4)
        err = ((pred[:, None, :] - q[None, :, :]) ** 2).sum(axis=2) + (
            (p[:, None, :] - rev[None, :, :]) ** 2
        ).sum(axis=2)
        transition = score[:, None] - err / (2 * sigma * sigma)
        parent = transition.argmax(axis=0)
        parents.append(parent)
        score = transition[parent, np.arange(len(q))] + b["scores"]
        if k in pinned:
            best = int(b["scores"].argmax())
            chosen = score[best]
            score[:] = -np.inf
            score[best] = chosen
        score -= score.max()
    path = [int(score.argmax())]
    for parent in reversed(parents):
        path.append(int(parent[path[-1]]))
    return path[::-1]


def solve_motion_track(observations, displacements, errors, closed=False, noise=1 / 12, pinned=()):
    """Fit observations and optical transport jointly in linear time."""
    values = np.asarray(observations, dtype=np.float64)
    n = len(values)
    if n < 2:
        return values
    steps = np.asarray(displacements, dtype=np.float64)
    error = np.asarray(errors, dtype=np.float64)
    observed_steps = np.diff(values, axis=0)
    residual = observed_steps - steps[: n - 1]
    variance = max(noise, float(np.median(residual**2)))
    weights = variance / (error + noise)
    diagonal = np.ones(n)
    adjacent = weights[: n - 1].copy()
    diagonal[:-1] += adjacent
    diagonal[1:] += adjacent
    rhs = values.copy()
    shape = (len(adjacent),) + (1,) * (values.ndim - 1)
    transport = adjacent.reshape(shape) * steps[: n - 1]
    rhs[:-1] -= transport
    rhs[1:] += transport

    # Dirichlet boundary conditions preserve a common rest pose while
    # the interior remains jointly optimized against optical transport.
    for i in pinned:
        if i:
            rhs[i - 1] += adjacent[i - 1] * values[i]
            adjacent[i - 1] = 0
        if i + 1 < n:
            rhs[i + 1] += adjacent[i] * values[i]
            adjacent[i] = 0
        diagonal[i] = 1
        rhs[i] = values[i]
    # Adjacent pinned nodes must not receive an eliminated neighbor's RHS.
    for i in pinned:
        rhs[i] = values[i]

    def solve(right):
        result = right.copy()
        pivots = diagonal.copy()
        for i in range(1, n):
            factor = -adjacent[i - 1] / pivots[i - 1]
            pivots[i] += factor * adjacent[i - 1]
            result[i] -= factor * result[i - 1]
        result[-1] /= pivots[-1]
        for i in range(n - 2, -1, -1):
            result[i] = (result[i] + adjacent[i] * result[i + 1]) / pivots[i]
        return result

    if not closed:
        return solve(rhs)
    # The closing edge is a rank-one update of the open tridiagonal system.
    edge = np.zeros(n)
    edge[0], edge[-1] = 1, -1
    closing = weights[-1]
    rhs[0] += closing * steps[-1]
    rhs[-1] -= closing * steps[-1]
    result = solve(rhs)
    correction = solve(edge)
    factor = closing * (result[0] - result[-1]) / (1 + closing * (correction[0] - correction[-1]))
    return result - correction.reshape((n,) + (1,) * (values.ndim - 1)) * factor


def transport_rig(points, geometries, pairs, closed, radius, axes=None, pinned=()):
    """Register translation and rotation from the same material patch."""
    points = np.asarray(points, dtype=np.float64)
    displacements, rotations, errors = [], [], []
    angles = None if axes is None else np.unwrap(np.arctan2(
        np.asarray(axes)[:, 1], np.asarray(axes)[:, 0]
    ))
    for k, (forward, backward) in enumerate(pairs):
        j = (k + 1) % len(points)
        r = radius if np.isscalar(radius) else (radius[k] + radius[j]) / 2
        f, fa, fe = local_rigid_motion(
            forward, backward, geometries[k], geometries[j], points[k], r
        )
        b, ba, be = local_rigid_motion(
            backward, forward, geometries[j], geometries[k], points[j], r
        )
        displacements.append((f - b) / 2)
        error = (fe + be + float(np.sum((f + b)**2))) / 3
        errors.append(error)
        delta = (fa - ba) / 2
        if angles is not None and j == 0:
            delta += 2 * math.pi * round((angles[0] - angles[k] - delta) / (2 * math.pi))
        rotations.append(delta)
    positions = solve_motion_track(points, displacements, errors, closed, pinned=pinned)
    if angles is None:
        return positions
    variance = 1 / (12 * radius**2)
    orientation = solve_motion_track(
        angles, rotations, np.asarray(errors) / radius**2, closed, noise=variance, pinned=pinned
    )
    return positions, np.column_stack((np.cos(orientation), np.sin(orientation)))


def joint_response(points, axes, radius, fps, unit, material, joint, reach, closed):
    """Integrate the damped joint exactly over each native time interval."""
    n = len(points)
    if n < 3 or joint == "fixed":
        return np.zeros(n)
    dt = 1 / fps
    acceleration = np.zeros_like(points)
    if closed:
        acceleration = (np.roll(points, -1, axis=0) - 2 * points + np.roll(points, 1, axis=0)) / dt**2
    else:
        acceleration[1:-1] = (points[2:] - 2 * points[1:-1] + points[:-2]) / dt**2
    tangent = np.column_stack((axes[:, 1], -axes[:, 0]))
    length = radius * reach
    force = -(acceleration * tangent).sum(axis=1) / length
    # A hinge rotates a rigid object; a flexural joint bends its material.
    compliance = material["flex"] if joint == "flex" else 1.0
    stiffness = unit / (length * max(compliance, np.finfo(np.float32).eps))
    decay = math.sqrt(stiffness) * (1 + material["roughness"]) / 2
    frequency = math.sqrt(max(0.0, stiffness - decay**2))
    identity = np.eye(2)
    generator = np.array([[0.0, 1.0], [-stiffness, -2 * decay]])
    transition = math.exp(-decay * dt) * (
        math.cos(frequency * dt) * identity
        + dt * np.sinc(frequency * dt / math.pi) * (generator + decay * identity)
    )
    drive = (identity - transition) @ np.array([1 / stiffness, 0.0])
    state = np.zeros(2)
    if closed:
        for f in force:
            state = transition @ state + drive * f
        state = np.linalg.solve(identity - np.linalg.matrix_power(transition, n), state)
    response = np.empty(n)
    for k, f in enumerate(force):
        response[k] = math.atan(state[0])
        state = transition @ state + drive * f
    if not closed:
        time = np.arange(n) * dt
        response *= -np.expm1(-time * decay) * -np.expm1(-(time[-1] - time) * decay)
    return response


def track_attachment_poses(
    context: WardrobeContext, c: SourceClip, wanted: dict[int, set[tuple[str, tuple[float, ...]]]]
) -> Iterator[tuple[int, AttachmentPose]]:
    # Track the native raster, not the much larger accessory canvas.
    # All pose coordinates are translated exactly once at publication.
    sequence = list(dict.fromkeys(c["sequence"]))
    yy, xx = np.indices((c["h"], c["w"]), dtype=np.float32)
    geometries = [
        measure_silhouette(read_native_frame(context, c, i, 1), xx, yy) for i in sequence
    ]
    pinned = tuple(
        k for k in sorted({0, len(sequence) - 1})
        if (c["file"], sequence[k]) in context.shared_boundaries
    )
    requested = set().union(*(values for values in wanted.values()))
    bindings = {}
    for role, _ in requested:
        for accessory in context.style["roles"][role]["accessories"]:
            key = accessory["binding"]
            bindings.setdefault(key[0], set()).add(key)

    def flow(a, b):
        return (
            estimate_optical_flow(a["gray"], b["gray"]),
            estimate_optical_flow(b["gray"], a["gray"]),
        )

    pairs = [flow(a, b) for a, b in zip(geometries, geometries[1:])]
    path = solve_head_path(geometries, pairs, pinned)
    observations = [g["candidates"][p] for g, p in zip(geometries, path)]
    closed = False
    if len(sequence) > 2 and not pinned:
        def difference(a, b):
            return float(np.abs(a["gray"].astype(np.float32) - b["gray"]).mean())

        adjacent = [difference(a, b) for a, b in zip(geometries, geometries[1:])]
        closed = difference(geometries[-1], geometries[0]) <= float(np.median(adjacent))
        if closed:
            pairs.append(flow(geometries[-1], geometries[0]))
    heads = transport_rig(
        observations, geometries, pairs, closed, [g["r"] * 0.57 for g in geometries],
        pinned=pinned,
    )
    radii = [
        max(1.0, min(g["r"] * 0.57, float(sample_field(g["dist"], head))))
        for g, head in zip(geometries, heads)
    ]
    observations = {mount: [] for mount in bindings}
    for g, head, radius in zip(geometries, heads, radii):
        chart = project_body_coordinates(g, head, radius)
        for mount in bindings:
            if mount[0] == "head":
                anchor, axis = locate_crown_contact(g, head, radius, mount[1])
            elif mount[0] == "body":
                anchor, axis, _ = locate_body_contact(g, chart, mount[1], mount[2], radius)
            else:
                anchor, axis, _ = locate_limb_contact(g, chart, mount[1], radius)
            observations[mount].append((anchor, axis))
    trajectories = {}
    responses = {}
    for mount, data in observations.items():
        anchors, axes = zip(*data)
        radius = context.reference_radii[mount]
        tracked, orientations = transport_rig(
            anchors, geometries, pairs, closed, radius, axes, pinned=pinned
        )
        trajectories[mount] = (tracked, orientations, radius)
        for key in bindings[mount]:
            _, material, joint, reach = key
            responses[key] = joint_response(
                tracked, orientations, radius, c["fps"], context.unit,
                context.style["materials"][material], joint, reach, closed,
            )
    del pairs, observations
    shift = np.array([context.pad, context.pad], dtype=np.float32)
    for k, i in enumerate(sequence):
        if i not in wanted:
            continue
        g, head, radius = geometries[k], heads[k], radii[k]
        gx, gy = image_gradient(g["gray"] / 255.0)
        contacts = {}
        for mount, (anchors, axes, physical_radius) in trajectories.items():
            anchor, normal = anchors[k], axes[k]
            px, py = anchor
            x = max(0, math.floor(px - 2 * physical_radius))
            X = min(g["gray"].shape[1], math.ceil(px + 2 * physical_radius) + 1)
            y = max(0, math.floor(py - 2 * physical_radius))
            Y = min(g["gray"].shape[0], math.ceil(py + 2 * physical_radius) + 1)
            q = np.s_[y:Y, x:X]
            support = (
                np.exp(-((xx[q] - px) ** 2 + (yy[q] - py) ** 2) / physical_radius**2)
                * g["alpha"][q]
            )
            direction = np.array([float((gx[q] * support).sum()), float((gy[q] * support).sum())])
            direction /= max(float(np.linalg.norm(direction)), 1e-6)
            contacts[mount] = (anchor + shift, normal, physical_radius, direction)
        yield i, dict(
            contacts=contacts,
            head=head + shift,
            radius=radius,
            sway={key: float(value[k]) for key, value in responses.items()},
            surfaces={
                name: np.pad(field, context.pad)
                for name, field in anatomical_surfaces(g, head, radius, xx, yy).items()
            },
        )
