"""Sequence-level head tracking and local attachment registration."""

import math
from functools import lru_cache
from collections.abc import Iterator
import numpy as np
from .context import WardrobeContext
from .native import read_native_frame
from .analysis import analyze_source
from .numerics import factor_tridiagonal, solve_factored
from .geometry import (
    measure_silhouette,
    locate_face_contact,
    body_axis,
    project_body_coordinates,
    observe_mount,
    project_skin_contact,
    skin_distance,
    anatomical_surfaces,
)
from .optics import (
    estimate_optical_flow, sample_field, sample_fields, image_gradient,
    local_rigid_motion, rigid_patch, temporal_surface,
)
from .types import AttachmentPose, SourceClip


def solve_head_path(geometries, pairs, pinned):
    def boundary_candidate(k):
        candidates = geometries[k]["candidates"]
        return int(np.argmin(np.sum((candidates - pinned[k])**2, axis=1)))
    # Global sequence-level tracking. Candidate emissions are constrained by
    # bidirectional optical flow, so a briefly occluded eye cannot send a hat
    # from the head to the back or feet.
    score = geometries[0]["scores"].copy()
    if 0 in pinned:
        best = boundary_candidate(0)
        score[:] = -np.inf
        score[best] = 0.0
    # Independent edge costs share a native tensor operation. Only the
    # max-plus dynamic program itself depends on the previous score.
    candidates = np.stack([g["candidates"] for g in geometries])
    pred = np.asarray([
        p + sample_fields(forward, p)
        for p, (forward, _) in zip(candidates, pairs)
    ])
    rev = np.asarray([
        q + sample_fields(backward, q)
        for q, (_, backward) in zip(candidates[1:], pairs)
    ])
    if not len(pairs):
        return [int(score.argmax())]
    errors = ((pred[:, :, None, :] - candidates[1:, None, :, :]) ** 2).sum(axis=3) + (
        (candidates[:-1, :, None, :] - rev[:, None, :, :]) ** 2
    ).sum(axis=3)
    parents = []
    for k, err in enumerate(errors, 1):
        a, b = geometries[k - 1], geometries[k]
        sigma = max(1.0, min(a["r"], b["r"]) / 4)
        transition = score[:, None] - err / (2 * sigma * sigma)
        parent = transition.argmax(axis=0)
        parents.append(parent)
        score = transition[parent, np.arange(len(parent))] + b["scores"]
        if k in pinned:
            best = boundary_candidate(k)
            chosen = score[best]
            score[:] = -np.inf
            score[best] = chosen
        score -= score.max()
    path = [int(score.argmax())]
    for parent in reversed(parents):
        path.append(int(parent[path[-1]]))
    return path[::-1]


def solve_motion_track(
    observations, displacements, errors, closed=False, noise=1 / 12,
    pinned=(), observation_precision=None,
):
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
    # Opposite consecutive innovations identify a transient landmark
    # detection error rather than a coherent movement of the skin.
    confidence = np.ones(n)
    if n > 2:
        innovation = (residual[:-1] - residual[1:]) / 2
        innovation = innovation**2
        if values.ndim > 1:
            innovation = innovation.mean(axis=1)
        uncertainty = variance + (error[: n - 2] + error[1 : n - 1]) / 4
        confidence[1:-1] = 1 / (1 + innovation / uncertainty)
    if observation_precision is not None:
        confidence *= observation_precision
    diagonal = confidence.copy()
    adjacent = weights[: n - 1].copy()
    diagonal[:-1] += adjacent
    diagonal[1:] += adjacent
    rhs = values * confidence.reshape((n,) + (1,) * (values.ndim - 1))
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

    off_diagonal = -adjacent
    factor = factor_tridiagonal(diagonal, off_diagonal)

    def solve(right):
        return solve_factored(factor, off_diagonal, right)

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


def transport_rig(
    points, geometries, pairs, closed, radius, axes=None, pinned=(),
    observation_confidence=None,
):
    """Register translation and rotation from the same material patch."""
    points = np.asarray(points, dtype=np.float64)
    displacements, rotations, errors = [], [], []
    angles = None if axes is None else np.unwrap(np.arctan2(
        np.asarray(axes)[:, 1], np.asarray(axes)[:, 0]
    ))
    fixed_radius = np.isscalar(radius)
    shared_patch = rigid_patch(radius) if fixed_radius else None
    for k, (forward, backward) in enumerate(pairs):
        j = (k + 1) % len(points)
        r = radius if fixed_radius else (radius[k] + radius[j]) / 2
        patch = shared_patch if fixed_radius else rigid_patch(r)
        f, fa, fe = local_rigid_motion(
            forward, backward, geometries[k], geometries[j], points[k], r, patch
        )
        b, ba, be = local_rigid_motion(
            backward, forward, geometries[j], geometries[k], points[j], r, patch
        )
        displacements.append((f - b) / 2)
        error = (fe + be + float(np.sum((f + b)**2))) / 3
        errors.append(error)
        delta = (fa - ba) / 2
        if angles is not None and j == 0:
            delta += 2 * math.pi * round((angles[0] - angles[k] - delta) / (2 * math.pi))
        rotations.append(delta)
    position_precision = angle_precision = None
    if observation_confidence is not None:
        translation, rotation = np.asarray(observation_confidence).T
        # Quantization precision competes with landmark-scale uncertainty.
        # Preserve the same banded solve and positive observation weights.
        position_precision = (1 / 12) / (1 / 12 + ((1 - translation) * radius)**2)
        angle_precision = (1 / 12) / (1 / 12 + ((1 - rotation) * radius)**2)
    positions = solve_motion_track(
        points, displacements, errors, closed, pinned=pinned,
        observation_precision=position_precision,
    )
    if angles is None:
        return positions
    variance = 1 / (12 * radius**2)
    orientation = solve_motion_track(
        angles, rotations, np.asarray(errors) / radius**2, closed, noise=variance,
        pinned=pinned, observation_precision=angle_precision,
    )
    return positions, np.column_stack((np.cos(orientation), np.sin(orientation)))


def joint_response(points, axes, radius, fps, unit, material, joint, reach, closed, pinned=()):
    """Integrate the damped joint exactly over each native time interval."""
    n = len(points)
    if n < 3 or joint == "fixed":
        return np.zeros(n)
    if not closed and any(0 < k < n - 1 for k in pinned):
        response = np.zeros(n)
        seams = sorted({0, n - 1, *pinned})
        for start, end in zip(seams, seams[1:]):
            interval = slice(start, end + 1)
            response[interval] = joint_response(
                points[interval], axes[interval], radius, fps, unit,
                material, joint, reach, False,
            )
        return response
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


def prepare_shared_rigs(context: WardrobeContext, source_files: set[str]) -> None:
    """Materialize each shared pose once in the common logical body lattice."""
    by_source = {clip["file"]: clip for clip in context.clips.values()}
    owners = {
        owner for frame, owner in context.shared_boundaries.items()
        if frame[0] in source_files and owner not in context.boundary_rigs
    }
    grouped = {}
    for source, index in sorted(owners):
        grouped.setdefault(source, []).append(index)
    for source, indices in grouped.items():
        clip = by_source[source]
        yy, xx = np.indices((clip["h"], clip["w"]), dtype=np.float32)
        offset = np.array([clip["x"], clip["y"]], dtype=np.float32)
        for index in indices:
            g = measure_silhouette(read_native_frame(context, clip, index, 1), xx, yy)
            head = g["candidates"][int(g["scores"].argmax())]
            radius = max(1.0, min(g["r"] * 0.57, float(sample_field(g["dist"], head))))
            chart = project_body_coordinates(g, head, radius)
            mounts = {}
            for mount in context.reference_radii:
                anchor, axis, size = observe_mount(g, chart, head, radius, mount)
                mounts[mount] = (anchor + offset, axis, size)
            context.boundary_rigs[source, index] = {
                "head": head + offset, "radius": radius, "mounts": mounts,
            }
        context.sources.pop(source, None)


def track_attachment_poses(
    context: WardrobeContext, c: SourceClip, wanted: dict[int, set[tuple[str, tuple[float, ...]]]]
) -> Iterator[tuple[int, AttachmentPose]]:
    # Track the native raster, not the much larger accessory canvas.
    # All pose coordinates are translated exactly once at publication.
    sequence = list(dict.fromkeys(c["sequence"]))
    yy, xx = np.indices((c["h"], c["w"]), dtype=np.float32)
    geometries, pairs = analyze_source(context, c, sequence, xx, yy)
    origin = np.array([c["x"], c["y"]], dtype=np.float32)
    shared = {
        k: context.boundary_rigs[owner]
        for k, index in enumerate(sequence)
        if (owner := context.shared_boundaries.get((c["file"], index))) is not None
    }
    pinned = tuple(shared)
    common_heads = {k: rig["head"] - origin for k, rig in shared.items()}
    requested = set().union(*(values for values in wanted.values()))
    bindings = {}
    for role, _ in requested:
        for accessory in context.style["roles"][role]["accessories"]:
            key = accessory["binding"]
            bindings.setdefault(key[0], set()).add(key)
            for part in accessory["paths"]:
                for mount in part.get("bind", ()):
                    if mount is not None:
                        bindings.setdefault(tuple(mount), set())

    def flow(a, b):
        return (
            estimate_optical_flow(a["gray"], b["gray"]),
            estimate_optical_flow(b["gray"], a["gray"]),
        )

    path = solve_head_path(geometries, pairs, common_heads)
    observations = [
        common_heads.get(k, g["candidates"][p])
        for k, (g, p) in enumerate(zip(geometries, path))
    ]
    closed = False
    if len(sequence) > 2 and not pinned:
        gray = np.stack([g["gray"] for g in geometries]).astype(np.float32)
        adjacent = np.abs(gray[:-1] - gray[1:]).mean(axis=(1, 2))
        closed = float(np.abs(gray[-1] - gray[0]).mean()) <= float(np.median(adjacent.astype(np.float64)))
        del gray
        if closed:
            pairs.append(flow(geometries[-1], geometries[0]))
    heads = transport_rig(
        observations, geometries, pairs, closed, [g["r"] * 0.57 for g in geometries],
        pinned=pinned,
    )
    radii = [
        shared[k]["radius"] if k in shared else
        max(1.0, min(g["r"] * 0.57, float(sample_field(g["dist"], head))))
        for k, (g, head) in enumerate(zip(geometries, heads))
    ]
    observations = {mount: [] for mount in bindings}
    face_confidence = []
    face_views = []
    for k, (g, head, radius) in enumerate(zip(geometries, heads, radii)):
        if k in shared:
            for mount in bindings:
                anchor, axis, _ = shared[k]["mounts"][mount]
                observations[mount].append((anchor - origin, axis))
                if mount[0] == "face":
                    face_confidence.append((1.0, 1.0))
                    face_views.append(locate_face_contact(g, head, radius)[4])
            continue
        chart = project_body_coordinates(g, head, radius)
        for mount in bindings:
            if mount[0] == "face":
                anchor, axis, _, confidence, view = locate_face_contact(g, head, radius)
                face_confidence.append(confidence)
                face_views.append(view)
            else:
                anchor, axis, _ = observe_mount(g, chart, head, radius, mount)
            observations[mount].append((anchor, axis))
    ocular_reliability = np.ones(len(sequence))
    if face_views:
        anchors = np.asarray([anchor for anchor, _ in observations[("face",)]])
        anterior = np.asarray([
            (head - anchor) @ body_axis(g, head) / radius
            for g, head, anchor, radius in zip(geometries, heads, anchors, radii)
        ])
        reference = float(np.median(anterior))
        spread = max(
            float(np.median(np.abs(anterior - reference))),
            1 / (math.sqrt(12) * float(np.median(radii))),
        )
        # Compact mouth contrast can resemble an eye during a blink.
        # Its posterior displacement is inconsistent with the clip's
        # intrinsic ocular plane, even when the raw contrast is strong.
        profile = np.asarray([view[0] for view in face_views])
        error = np.minimum(anterior - reference, 0) / spread
        ocular_reliability = np.exp(-0.5 * error**2 * (1 - profile))
        ocular_reliability[list(pinned)] = 1
        face_confidence = np.asarray(face_confidence) * ocular_reliability[:, None]
    trajectories = {}
    responses = {}
    for mount, data in observations.items():
        anchors, axes = zip(*data)
        radius = context.reference_radii[mount]
        tracked, orientations = transport_rig(
            anchors, geometries, pairs, closed, radius, axes, pinned=pinned,
            observation_confidence=face_confidence if mount[0] == "face" else None,
        )
        tracked = np.asarray([
            point if k in shared else project_skin_contact(g, point, anchors[k])
            for k, (g, point) in enumerate(zip(geometries, tracked))
        ])
        trajectories[mount] = (tracked, orientations, radius)
        for key in bindings[mount]:
            _, material, joint, reach = key
            responses[key] = joint_response(
                tracked, orientations, radius,
                c["fps"] * context.style["motion"]["playbackRate"], context.unit,
                context.style["materials"][material], joint, reach, closed, pinned,
            )
    del observations
    grid = np.stack((xx, yy), axis=2)

    @lru_cache(maxsize=3)
    def surface(k):
        return anatomical_surfaces(geometries[k], heads[k], radii[k], xx, yy)

    def registered_surfaces(k):
        fields = surface(k)
        g = geometries[k]
        evidence = fields["limb"] - fields["body"]
        total = evidence.copy()
        weights = np.ones_like(evidence)
        neighbors = []
        if k > 0 or closed:
            neighbors.append(((k - 1) % len(sequence), *reversed(pairs[k - 1])))
        if k + 1 < len(sequence) or closed:
            neighbors.append(((k + 1) % len(sequence), *pairs[k]))
        for j, outward, inward in neighbors:
            other = surface(j)
            q = geometries[j]
            transported, confidence = temporal_surface(
                other["limb"] - other["body"], outward, inward, grid,
                g["alpha"], q["alpha"], g["gray"], q["gray"],
            )
            total += transported
            weights += confidence
        limb = fields["body"] + total / weights
        return {
            "body": fields["body"],
            "head": fields["head"],
            "limb": limb,
            "native": np.maximum(fields["head"], limb),
        }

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
            # A weak or symmetric luminance gradient supplies little
            # lighting evidence; do not amplify it to a unit direction.
            direction /= max(float((np.hypot(gx[q], gy[q]) * support).sum()), 1e-6)
            contacts[mount] = (anchor + shift, normal, physical_radius, direction)
        skin = skin_distance(g, context.pad)
        yield i, dict(
            skin=skin,
            skin_gradient=np.stack(image_gradient(skin), axis=-1),
            contacts=contacts,
            face_view=(
                (face_views[k][0], face_views[k][1], face_views[k][2] + shift,
                 float(ocular_reliability[k]))
                if face_views else None
            ),
            head=head + shift,
            radius=radius,
            sway={key: float(value[k]) for key, value in responses.items()},
            surfaces={
                name: np.pad(field, context.pad)
                for name, field in registered_surfaces(k).items()
            },
        )
