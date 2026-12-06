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
    anatomical_surfaces,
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


def solve_motion_track(observations, displacements, errors, closed=False):
    """Fit observations and optical transport jointly in linear time."""
    values = np.asarray(observations, dtype=np.float64)
    n = len(values)
    if n < 2:
        return values
    steps = np.asarray(displacements, dtype=np.float64)
    error = np.asarray(errors, dtype=np.float64)
    observed_steps = np.diff(values, axis=0)
    residual = observed_steps - steps[: n - 1]
    variance = max(1 / 12, float(np.median(residual**2)))
    weights = variance / (error + 1 / 12)
    diagonal = np.ones(n)
    adjacent = weights[: n - 1]
    diagonal[:-1] += adjacent
    diagonal[1:] += adjacent
    rhs = values.copy()
    shape = (len(adjacent),) + (1,) * (values.ndim - 1)
    transport = adjacent.reshape(shape) * steps[: n - 1]
    rhs[:-1] -= transport
    rhs[1:] += transport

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


def transport_contacts(points, pairs, closed):
    points = np.asarray(points, dtype=np.float64)
    displacements, errors = [], []
    for k, (forward, backward) in enumerate(pairs):
        j = (k + 1) % len(points)
        f = sample_field(forward, points[k])
        b = sample_field(backward, points[j])
        displacements.append((f - b) / 2)
        errors.append(float(np.dot(f + b, f + b)) / 4)
    return solve_motion_track(points, displacements, errors, closed)


def transport_axes(points, axes, radius, pairs, closed):
    axes = np.asarray(axes, dtype=np.float64)
    angles = np.unwrap(np.arctan2(axes[:, 1], axes[:, 0]))
    displacements, errors = [], []

    def rotation(vector, shifted):
        return math.atan2(
            vector[0] * shifted[1] - vector[1] * shifted[0], float(vector @ shifted)
        )

    for k, (forward, backward) in enumerate(pairs):
        j = (k + 1) % len(points)
        a, b = points[k], points[j]
        u, v = axes[k] * radius / 2, axes[j] * radius / 2
        f = rotation(u, u + sample_field(forward, a + u) - sample_field(forward, a))
        r = rotation(v, v + sample_field(backward, b + v) - sample_field(backward, b))
        delta = (f - r) / 2
        if j == 0:
            # Preserve the unwrapped winding when the source is cyclic.
            delta += 2 * math.pi * round((angles[0] - angles[k] - delta) / (2 * math.pi))
        displacements.append(delta)
        errors.append((f + r) ** 2 / 4)
    result = solve_motion_track(angles, displacements, errors, closed)
    return np.column_stack((np.cos(result), np.sin(result)))


def material_response(points, axes, radius, fps, unit, material, closed):
    """Solve a damped, driven rotational mode at the native sample rate."""
    n = len(points)
    if n < 3 or not material["flex"]:
        return np.zeros(n)
    dt = 1 / fps
    acceleration = np.zeros_like(points)
    if closed:
        acceleration = (np.roll(points, -1, axis=0) - 2 * points + np.roll(points, 1, axis=0)) / dt**2
    else:
        acceleration[1:-1] = (points[2:] - 2 * points[1:-1] + points[:-2]) / dt**2
    tangent = np.column_stack((axes[:, 1], -axes[:, 0]))
    force = -(acceleration * tangent).sum(axis=1) / radius
    stiffness = unit / (radius * material["flex"])
    damping = math.sqrt(stiffness) * (1 + material["roughness"])
    denominator = 1 + dt * damping + dt**2 * stiffness
    transition = np.array(
        [
            [1 - dt**2 * stiffness / denominator, dt / denominator],
            [-dt * stiffness / denominator, 1 / denominator],
        ]
    )
    drive = np.array([dt**2, dt]) / denominator
    state = np.zeros(2)
    if closed:
        for f in force:
            state = transition @ state + drive * f
        state = np.linalg.solve(np.eye(2) - np.linalg.matrix_power(transition, n), state)
    response = np.empty(n)
    for k, f in enumerate(force):
        response[k] = math.atan(state[0])
        state = transition @ state + drive * f
    if not closed:
        # Shared/reversed source actions meet at their neutral material state.
        time = np.arange(n) * dt
        settle = math.sqrt(stiffness)
        response *= -np.expm1(-time * settle) * -np.expm1(-(time[-1] - time) * settle)
    return response


def track_attachment_poses(
    context: WardrobeContext, c: SourceClip, wanted: dict[int, set[tuple[str, tuple[float, ...]]]]
) -> Iterator[tuple[int, AttachmentPose]]:
    sequence = list(dict.fromkeys(c["sequence"]))
    first = render_pose_canvas(context, c, sequence[0])[0]
    yy, xx = np.indices((first.height, first.width), dtype=np.float32)
    geometries = [
        measure_silhouette(render_pose_canvas(context, c, i)[0], xx, yy) for i in sequence
    ]
    requested = set().union(*(values for values in wanted.values()))
    materials = {}
    for role, _ in requested:
        for accessory in context.style["roles"][role]["accessories"]:
            materials.setdefault(tuple(accessory["anchor"]), set()).add(accessory["material"])

    def flow(a, b):
        return (
            estimate_optical_flow(a["gray"], b["gray"]),
            estimate_optical_flow(b["gray"], a["gray"]),
        )

    pairs = [flow(a, b) for a, b in zip(geometries, geometries[1:])]
    path = solve_head_path(geometries, pairs)
    observations = [g["candidates"][p] for g, p in zip(geometries, path)]
    closed = False
    if len(sequence) > 2:
        def difference(a, b):
            return float(np.abs(a["gray"].astype(np.float32) - b["gray"]).mean())

        adjacent = [difference(a, b) for a, b in zip(geometries, geometries[1:])]
        closed = difference(geometries[-1], geometries[0]) <= float(np.median(adjacent))
        if closed:
            pairs.append(flow(geometries[-1], geometries[0]))
    heads = transport_contacts(observations, pairs, closed)
    radii = [
        max(1.0, min(g["r"] * 0.57, float(sample_field(g["dist"], head))))
        for g, head in zip(geometries, heads)
    ]
    observations = {mount: [] for mount in materials}
    for g, head, radius in zip(geometries, heads, radii):
        chart = project_body_coordinates(g, head, radius)
        for mount in materials:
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
        tracked = transport_contacts(anchors, pairs, closed)
        orientations = transport_axes(anchors, axes, radius, pairs, closed)
        trajectories[mount] = (tracked, orientations, radius)
        for material in materials[mount]:
            responses[mount, material] = material_response(
                tracked, orientations, radius, c["fps"], context.unit,
                context.style["materials"][material], closed,
            )
    del pairs, observations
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
            contacts[mount] = (anchor, normal, physical_radius, direction)
        yield i, dict(
            contacts=contacts,
            head=head,
            radius=radius,
            sway={key: float(value[k]) for key, value in responses.items()},
            surfaces=anatomical_surfaces(g, head, radius, xx, yy),
        )
