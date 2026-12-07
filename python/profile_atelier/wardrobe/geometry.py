"""Silhouette measurements and intrinsic attachment coordinates."""

import cv2
import math
import numpy as np
from .optics import sample_field, sample_fields


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def weighted_centroid(x, y, w, axis=None):
    mass = np.maximum(w.sum(axis=axis), np.finfo(np.float32).eps)
    return np.stack(
        ((x * w).sum(axis=axis) / mass, (y * w).sum(axis=axis) / mass),
        axis=-1,
    ).astype(np.float32, copy=False)


def measure_silhouette(im, x, y):
    rgba = np.asarray(im, dtype=np.float32) / 255
    lum = rgba[..., :3] @ np.array([0.3, 0.6, 0.1], np.float32)
    alpha = rgba[..., 3]
    mask = alpha > 0.2
    dist = cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 5)
    core = dist**4
    torso = weighted_centroid(x, y, core)
    cx, cy = torso
    r = max(float(dist.max()), 1.0)
    ys, xs = np.nonzero(mask)
    aspect = float(smoothstep(0.85, 1.55, (xs.max() - xs.min() + 1) / (ys.max() - ys.min() + 1)))
    dx, dy = x - cx, y - cy
    rho = np.hypot(dx, dy) / r
    blur = lambda v: cv2.GaussianBlur(v, (0, 0), max(1.0, r / 5))
    local = blur(lum * alpha) / np.maximum(blur(alpha), 0.01)
    eyes = (
        np.maximum(local - lum, 0)
        * smoothstep(0.48, 0.16, lum)
        * smoothstep(0.6, 1.1, rho)
        * smoothstep(2.5, 1.8, rho)
        * smoothstep(cy + r * 0.5, cy - r * 0.35, y)
        * (alpha > 0.8)
        * (dist > 0.7)
    )
    # Sample overlapping potential head lobes. Thick silhouette support,
    # radial separation, and compact eye contrast distinguish head from limbs.
    n = max(7, math.ceil(math.pi * r / (r / 3)))
    targets = []
    for angle in np.linspace(-math.pi * 1.08, math.pi * 0.08, n):
        d = np.array([math.cos(angle), math.sin(angle)], np.float32)
        targets.append(torso + d * r * (1.15 + 0.35 * aspect * abs(d[0])))
    targets = np.asarray(targets)
    # Evaluate the candidate lattice in one native array operation. The
    # candidate axis is independent; the source pixel reductions are unchanged.
    region = (
        np.exp(
            -((x - targets[:, 0, None, None]) ** 2 + (y - targets[:, 1, None, None]) ** 2)
            / max(1.0, (0.48 * r) ** 2)
        )
        * alpha
        * smoothstep(0.45, 0.85, rho)
        * smoothstep(0, 0.3, dist / r)
    )
    candidates = weighted_centroid(x, y, region, axis=(1, 2))
    localeyes = eyes * np.exp(
        -((x - candidates[:, 0, None, None]) ** 2 + (y - candidates[:, 1, None, None]) ** 2)
        / max(1.0, (0.65 * r) ** 2)
    )
    strengths = localeyes.sum(axis=(1, 2))
    centers = weighted_centroid(x, y, localeyes, axis=(1, 2))
    # Preserve the scalar landmark update and its rounding behavior.
    for i, (strength, e) in enumerate(zip(strengths, centers)):
        strength = float(strength)
        if strength > 1e-7:
            v = torso - e
            e += v / max(float(np.linalg.norm(v)), 1.0) * r * 0.13
            w = strength / (strength + 0.2)
            candidates[i] = candidates[i] * (1 - w) + e * w
    scores = []
    evidence = [float(strength) for strength in strengths]
    for h, thick, strength in zip(candidates, sample_fields(dist, candidates), evidence):
        v = (h - torso) / r
        separation = float(np.linalg.norm(v))
        thick = float(thick) / r
        shape = max(1e-4, (separation - 0.45) * max(thick, 0.0))
        orientation = (1 - aspect) * (-v[1]) + aspect * abs(v[0])
        scores.append(math.log(shape + 0.03) + orientation + 2 * math.log1p(strength * 5))
    gray = np.rint(np.clip((0.75 * lum + 0.25) * alpha, 0, 1) * 255).astype(np.uint8)
    # Internal hands and overlapping limbs need not touch the silhouette.
    # Estimate their dark contrast against a broad local skin/background
    # field, in addition to the existing geometric evidence.
    background = cv2.GaussianBlur(lum * alpha, (0, 0), r / 2) / np.maximum(
        cv2.GaussianBlur(alpha, (0, 0), r / 2), 1 / 255
    )
    contrast = np.maximum(0.0, background - lum) / np.maximum(background, 1 / 255)
    return {
        "gray": gray,
        "contrast": contrast.astype(np.float32),
        "alpha": alpha,
        "mask": mask,
        "dist": dist,
        "torso": torso,
        "r": r,
        "candidates": np.asarray(candidates, np.float32),
        "scores": np.asarray(scores),
        "evidence": evidence,
    }


def body_axis(g, head):
    axis = g["torso"] - head
    length = float(np.linalg.norm(axis))
    return axis / length if length > 1e-6 else np.array([0, 1], np.float32)


def locate_crown_contact(g, head, r, offset=0.0):
    """Fit the outward head contour in its intrinsic, rotating coordinates."""
    body = body_axis(g, head)
    pitch = float(body[0]**2)
    # The skull retains its dorsal direction as the torso approaches the
    # ground. Transport the crown independently of the body chart.
    axis = (1 - pitch) * body + pitch * np.array([0, 1], np.float32)
    axis /= max(float(np.linalg.norm(axis)), np.finfo(np.float32).eps)
    tangent = np.array([axis[1], -axis[0]], np.float32)
    transverse = np.arange(-math.ceil(2 * r), math.ceil(2 * r) + 1, dtype=np.float32)
    longitudinal = np.arange(-math.ceil(3 * r), math.ceil(r) + 1, dtype=np.float32)
    locations = (
        head + transverse[:, None, None] * tangent
        + longitudinal[None, :, None] * axis
    )
    samples = cv2.remap(
        g["alpha"], locations.astype(np.float32), None, cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_CONSTANT,
    )
    occupied = samples > 0.2
    rows = np.flatnonzero(occupied.any(axis=1))
    if not len(rows):
        return head.copy(), axis
    hit = occupied[rows]
    indices = np.arange(samples.shape[1])
    nearest = np.argmin(np.where(hit, np.abs(longitudinal), np.inf), axis=1)
    # The start of the selected contiguous run follows its last empty cell.
    # Batched reductions replace both the row loop and its backward scan.
    starts = np.max(
        np.where(~hit & (indices < nearest[:, None]), indices + 1, 0), axis=1,
    )
    u = transverse[rows]
    v = longitudinal[starts].copy()
    interior = starts > 0
    rr, j = rows[interior], starts[interior]
    a, b = samples[rr, j], samples[rr, j - 1]
    v[interior] -= (a - 0.2) / (a - b)
    # A boundary sample previously entered the contour as a Python float.
    # Retain the resulting dtype as well as the interpolated sample values.
    if not interior.all():
        v = v.astype(np.float64)
    target = float(np.clip(offset * r, u[0], u[-1]))
    weights = np.exp(-((u - target) / max(1.0, r * 0.4))**2)
    dx = u - np.average(u, weights=weights)
    dy = v - np.average(v, weights=weights)
    slope = float(np.sum(weights * dx * dy) / max(np.sum(weights * dx**2), 1e-6))
    normal = axis - slope * tangent
    normal /= np.linalg.norm(normal)
    return head + target * tangent + np.interp(target, u, v) * axis, normal


def project_skin_contact(g, point, observation):
    """Project detached roots to the observed skin without scaling the object."""
    if sample_field(g["alpha"], point) >= 0.2:
        return point
    yy, xx = np.nonzero(g["mask"])
    pixels = np.column_stack((xx, yy))
    # The observation breaks ties between disconnected anatomical regions.
    distance = np.sum((pixels - point)**2, axis=1)
    prior = np.sum((pixels - observation)**2, axis=1)
    inner = pixels[np.argmin(distance + prior / max(1.0, g["r"]**2))].astype(np.float64)
    outer = np.asarray(point, dtype=np.float64)
    steps = max(0, math.ceil(math.log2(max(1.0, 32 * np.linalg.norm(outer - inner)))))
    for _ in range(steps):
        middle = (inner + outer) / 2
        if sample_field(g["alpha"], middle) >= 0.2:
            inner = middle
        else:
            outer = middle
    return inner


def skin_distance(g, pad):
    mask = np.pad(g["mask"].astype(np.uint8), pad)
    return (
        cv2.distanceTransform(mask, cv2.DIST_L2, 5)
        - cv2.distanceTransform(1 - mask, cv2.DIST_L2, 5)
    )


def project_body_coordinates(g, head, head_radius):
    # The head-to-torso direction is intrinsic to the native pose, not
    # the direction of page motion. Thick foreground excludes distal
    # limbs from the longitudinal range whenever torso evidence exists.
    axis = body_axis(g, head)
    tangent = np.array([axis[1], -axis[0]], np.float32)
    ys, xs = np.nonzero(g["mask"])
    points = np.column_stack((xs, ys)).astype(np.float32)
    delta = points - head
    v = delta @ axis
    u = delta @ tangent
    thickness = g["dist"][ys, xs]
    thick = thickness >= g["r"] * 0.3
    rear = float(np.max(v[thick])) if thick.any() else float(v.max())
    # Start below the tracked face; end on the posterior torso rather
    # than at a foot extended by a crawl or jump.
    start = min(head_radius, max(0.0, rear))
    end = max(start, rear)
    return points, v, u, thickness, axis, start, end, {}


def locate_body_contact(g, chart, t, side, head_radius, medial=False):
    points, v, u, thickness, axis, start, end, sections = chart
    if t not in sections:
        target = start + t * (end - start)
        band = np.abs(v - target)
        local = band <= max(1.0, g["r"] * 0.27)
        core = local & (thickness >= g["r"] * 0.18)
        if not core.any():
            core = local
        if not core.any():
            core = band == band.min()
        lo = float(u[core].min())
        hi = float(u[core].max())
        candidates = np.flatnonzero(local) if local.any() else np.flatnonzero(core)
        longitudinal = (v[candidates] - target) ** 2 + np.maximum(
            0.0, g["r"] * 0.15 - thickness[candidates]
        ) ** 2
        sections[t] = (lo, hi, candidates, longitudinal)
    lo, hi, candidates, longitudinal = sections[t]
    if medial:
        # The foreground silhouette includes arms. A chest attachment
        # belongs to the torso's medial disk, not the outer limb contour.
        support = thickness[candidates]**2 * np.exp(
            -longitudinal / max(1.0, head_radius**2)
        )
        center = float(np.average(u[candidates], weights=support))
        half_width = float(np.average(thickness[candidates], weights=support))
        transverse = np.clip(center + side * half_width, lo, hi)
    else:
        transverse = (lo + hi) / 2 + side * (hi - lo) / 2
    # Project to actual skin. Prefer a substantial local contact over a
    # thin distal silhouette, while preserving the requested side.
    error = longitudinal + (u[candidates] - transverse) ** 2
    radius = min(head_radius, max(1.0, (hi - lo) / 2))
    # A continuous contact expectation removes integer-pixel argmin jumps.
    support = np.exp(-(error - error.min()) / max(0.5, radius / 10)**2)
    anchor = np.average(points[candidates], axis=0, weights=support).astype(np.float32)
    return anchor, axis, radius


def locate_limb_contact(g, chart, side, head_radius):
    points, v, u, thickness, axis, start, end, _ = chart
    posterior = v >= end
    side_support = posterior & (u * side >= 0)
    if not side_support.any():
        side_support = posterior
    if not side_support.any():
        side_support = v >= v.max()
    candidates = np.flatnonzero(side_support)
    # Seek the distal limb's thick supported segment rather than the
    # outermost isolated toe. The attachment is always on native skin.
    distal = v[candidates]
    transverse = u[candidates] * side
    span = max(1.0, float(distal.max() - distal.min()))
    lateral = max(1.0, float(transverse.max() - transverse.min()))
    score = (
        (distal - distal.min()) / span
        + (transverse - transverse.min()) / lateral
        + thickness[candidates] / max(1.0, head_radius)
    )
    weight = np.exp((score - score.max()) * max(1.0, head_radius))
    anchor = np.average(points[candidates], axis=0, weights=weight).astype(np.float32)
    radius = min(head_radius, max(1.0, float(np.average(thickness[candidates], weights=weight)) * 1.5))
    return anchor, axis, radius


def locate_face_contact(g, head, radius):
    """Register the ocular plane from paired local contrast evidence."""
    axis = body_axis(g, head)
    tangent = np.array([axis[1], -axis[0]], np.float32)
    y, x = np.indices(g["gray"].shape, dtype=np.float32)
    dx, dy = x - head[0], y - head[1]
    u = dx * tangent[0] + dy * tangent[1]
    v = dx * axis[0] + dy * axis[1]
    # The tracked head is the prior, not the crown. Evidence is evaluated
    # in its rotating anatomical coordinates, including sideways poses.
    darkness = np.maximum(0.0, 1 - g["gray"].astype(np.float32) / 255)
    evidence = g["contrast"]**2 * darkness**2 * g["alpha"]**4
    evidence *= np.exp(-((v / radius + 0.2) / 0.65)**2)
    # Eyes occupy the anterior skull, not the posterior mouth and hands.
    evidence *= smoothstep(0.0, -0.35, v / radius)
    centers = []
    priors = []
    confidence = []
    masses = []
    for side in (-1, 1):
        prior = head + radius * (side * 0.45 * tangent - 0.2 * axis)
        support = evidence * np.exp(-((u / radius - side * 0.45) / 0.5)**2)
        support *= smoothstep(0.0, 0.2, side * u / radius)
        # Localize a compact ocular lobe instead of averaging disconnected
        # shadows into a fictitious landmark between them.
        peak = cv2.GaussianBlur(support, (0, 0), max(0.5, radius / 10))
        py, px = np.unravel_index(peak.argmax(), peak.shape)
        support *= np.exp(-((x - px)**2 + (y - py)**2) / (radius / 5)**2)
        mass = float(support.sum())
        # Use one quantization cell of integrated contrast as the noise
        # floor. A missing eye approaches its anatomical prior continuously.
        weight = mass / (mass + 1 / 255)
        observed = weighted_centroid(x, y, support)
        centers.append(prior + weight * (observed - prior))
        priors.append(prior)
        confidence.append(weight)
        masses.append(mass)
    left, right = centers
    separation = right - left
    half_gap = float(np.linalg.norm(separation)) / 2
    # Bilateral evidence must be balanced to determine a rotation. A
    # strong single eye still constrains translation but not the eye axis.
    balance = 2 * math.sqrt(masses[0] * masses[1]) / max(
        sum(masses), np.finfo(np.float32).eps
    )
    pair_weight = math.sqrt(confidence[0] * confidence[1]) * balance
    lateral = separation / max(2 * half_gap, np.finfo(np.float32).eps)
    # Preserve the anatomical handedness when the visible eye pair is weak.
    lateral = tangent + pair_weight * (lateral - tangent)
    lateral /= max(float(np.linalg.norm(lateral)), np.finfo(np.float32).eps)
    normal = np.array([-lateral[1], lateral[0]], np.float32)
    center = (priors[0] + priors[1]) / 2
    center += ((left - priors[0]) + (right - priors[1])) / max(1.0, sum(confidence))
    # In a pitched body view the upper ocular lobe supplies the near
    # landmark. Blend the projected frame toward it instead of moving both
    # lenses onto the same silhouette plane.
    profile = float(axis[0]**2)
    side = -1 if axis[0] < 0 else 1
    eye = centers[0 if side < 0 else 1]
    return (
        center, normal, max(1.0, half_gap),
        (sum(confidence) / 2, pair_weight),
        (profile, side, eye),
    )


def locate_carry_contact(g, chart, t, side, radius):
    """Keep a carried load on supported dorsal skin as the body pitches."""
    axis = chart[4]
    tangent = np.array([axis[1], -axis[0]], np.float32)
    if side == 0:
        return locate_body_contact(g, chart, t, side, radius)
    handedness = math.copysign(1.0, side)
    horizontal = float(axis[0]**2)
    outward = (1 - horizontal) * handedness * tangent
    outward += horizontal * np.array([0, -1], np.float32)
    outward /= np.linalg.norm(outward)
    # Project the changing carrying direction into the same intrinsic
    # torso cross section. Preserve rigid geometry, not a screen offset.
    projected_side = abs(side) * float(outward @ tangent)
    anchor, _, size = locate_body_contact(g, chart, t, projected_side, radius)
    local_tangent = handedness * outward
    normal = np.array([-local_tangent[1], local_tangent[0]], np.float32)
    return anchor, normal, size


def observe_mount(g, chart, head, radius, mount):
    if mount[0] == "carry":
        return locate_carry_contact(g, chart, mount[1], mount[2], radius)
    if mount[0] == "face":
        return locate_face_contact(g, head, radius)[:3]
    if mount[0] == "head":
        anchor, axis = locate_crown_contact(g, head, radius, mount[1])
        return anchor, axis, radius
    if mount[0] == "body":
        return locate_body_contact(g, chart, mount[1], mount[2], radius, medial=True)
    return locate_limb_contact(g, chart, mount[1], radius)


def anatomical_surfaces(g, head, radius, x, y):
    """Estimate ordered visible surfaces from the registered native silhouette."""
    longitudinal = body_axis(g, head)
    dx, dy = x - head[0], y - head[1]
    along = dx * longitudinal[0] + dy * longitudinal[1]
    across = dx * longitudinal[1] - dy * longitudinal[0]
    thickness = g["dist"] / g["r"]
    body = thickness
    head_support = smoothstep(1.6, 0.75, np.hypot(dx, dy) / radius)
    posterior = smoothstep(0.0, 1.0, along / radius)
    outer = (
        smoothstep(0.55, 1.25, np.abs(across) / g["r"])
        * smoothstep(0.75, 0.2, thickness)
        * posterior * g["alpha"]
    )
    interior = (
        g["alpha"] * smoothstep(0.15, 0.45, thickness)
        * smoothstep(0.0, 0.5, np.abs(across) / radius)
        * smoothstep(0.5, 1.5, along / radius)
    )
    contrast = g["contrast"]
    noise = max(1 / 255, math.sqrt(float(
        np.sum(interior * contrast**2) / max(float(interior.sum()), 1e-6)
    )))
    # Dark fingertips and arm seams are visible evidence of a foreground
    # anatomical component. Close their gaps at native skin scale, then
    # propagate the evidence over the connected local limb patch.
    support = g["alpha"] * posterior
    hands = smoothstep(noise, 2 * noise, contrast) * support
    extent = max(1, round(g["r"] / 5))
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (2 * extent + 1, 2 * extent + 1))
    hands = cv2.morphologyEx(hands, cv2.MORPH_CLOSE, kernel)
    hands = np.maximum(hands, cv2.GaussianBlur(hands, (0, 0), extent / 2))
    # The fingers and their enclosing seams delimit a thicker foreground
    # limb than the dark pixels alone. Use the native anatomical ruler
    # to extend strong evidence across the adjacent bright arm surface.
    distance = cv2.distanceTransform((hands < 0.5).astype(np.uint8), cv2.DIST_L2, 5)
    raised = float(np.max(hands * np.exp(-(dx**2 + dy**2) / (2 * radius**2))))
    reach = max(1.0, radius * (1 + raised) / 2)
    connected = smoothstep(reach, 0, distance)
    limb_support = np.maximum(outer, np.maximum(hands, connected) * support)
    face = body + head_support
    limb = body + limb_support
    return {
        "head": face.astype(np.float32),
        "body": body.astype(np.float32),
        "limb": limb.astype(np.float32),
        "native": np.maximum(face, limb).astype(np.float32),
    }
