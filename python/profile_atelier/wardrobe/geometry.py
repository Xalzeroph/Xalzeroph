"""Silhouette measurements and intrinsic attachment coordinates."""

import cv2
import math
import numpy as np
from .optics import sample_field


def smoothstep(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3 - 2 * t)


def weighted_centroid(x, y, w):
    n = max(float(w.sum()), np.finfo(np.float32).eps)
    return np.array([(x * w).sum() / n, (y * w).sum() / n], np.float32)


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
    candidates = []
    scores = []
    evidence = []
    n = max(7, math.ceil(math.pi * r / (r / 3)))
    for angle in np.linspace(-math.pi * 1.08, math.pi * 0.08, n):
        d = np.array([math.cos(angle), math.sin(angle)], np.float32)
        target = torso + d * r * (1.15 + 0.35 * aspect * abs(d[0]))
        region = (
            np.exp(-((x - target[0]) ** 2 + (y - target[1]) ** 2) / max(1.0, (0.48 * r) ** 2))
            * alpha
            * smoothstep(0.45, 0.85, rho)
            * smoothstep(0, 0.3, dist / r)
        )
        h = weighted_centroid(x, y, region)
        localeyes = eyes * np.exp(-((x - h[0]) ** 2 + (y - h[1]) ** 2) / max(1.0, (0.65 * r) ** 2))
        strength = float(localeyes.sum())
        if strength > 1e-7:
            e = weighted_centroid(x, y, localeyes)
            v = torso - e
            e += v / max(float(np.linalg.norm(v)), 1.0) * r * 0.13
            w = strength / (strength + 0.2)
            h = h * (1 - w) + e * w
        v = (h - torso) / r
        separation = float(np.linalg.norm(v))
        thick = float(sample_field(dist, h)) / r
        shape = max(1e-4, (separation - 0.45) * max(thick, 0.0))
        orientation = (1 - aspect) * (-v[1]) + aspect * abs(v[0])
        scores.append(math.log(shape + 0.03) + orientation + 2 * math.log1p(strength * 5))
        candidates.append(h)
        evidence.append(strength)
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


def locate_crown_contact(g, head, r, offset=0.0):
    """Subpixel crown registration from the connected head contour."""
    mask = g["mask"]
    alpha = g["alpha"]
    height, width = mask.shape
    y = float(np.clip(head[1], 0, height - 1))
    lo = max(0, math.floor(y - r))
    hi = min(height, math.ceil(y + r) + 1)
    columns = np.flatnonzero(mask[lo:hi].any(axis=0))
    if not len(columns):
        columns = np.flatnonzero(mask.any(axis=0))
    target = float(np.clip(head[0] + offset * r, columns[0], columns[-1]))

    def top(i):
        hits = np.flatnonzero(mask[:, i])
        j = int(hits[np.argmin(np.abs(hits - y))])
        while j > 0 and mask[j - 1, i]:
            j -= 1
        if j == 0:
            return 0.0
        before, after = float(alpha[j - 1, i]), float(alpha[j, i])
        return j - 1 + (0.2 - before) / max(after - before, 1e-6)

    distance = np.abs(columns - target)
    support = columns[distance <= max(1.0, r * 0.4)]
    if not len(support):
        support = columns[np.argsort(distance)[:2]]
        support.sort()
    heights = np.asarray([top(i) for i in support])
    weights = np.exp(-((support - target) / max(1.0, r * 0.4))**2)
    mean_x = float(np.average(support, weights=weights))
    mean_y = float(np.average(heights, weights=weights))
    dx, dy = support - mean_x, heights - mean_y
    slope = float(np.sum(weights * dx * dy) / max(np.sum(weights * dx**2), 1e-6))
    x = float(np.clip(target, support[0], support[-1]))
    y0 = float(np.interp(x, support, heights))
    axis = np.array([-slope, 1.0], np.float32)
    axis /= np.linalg.norm(axis)
    return np.array([x, y0], np.float32), axis


def project_body_coordinates(g, head, head_radius):
    # The head-to-torso direction is intrinsic to the native pose, not
    # the direction of page motion. Thick foreground excludes distal
    # limbs from the longitudinal range whenever torso evidence exists.
    longitudinal = g["torso"] - head
    length = float(np.linalg.norm(longitudinal))
    axis = longitudinal / length if length > 1e-6 else np.array([0.0, 1.0], np.float32)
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


def locate_body_contact(g, chart, t, side, head_radius):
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
    i = candidates[int(np.argmax(score))]
    radius = min(head_radius, max(1.0, float(thickness[i]) * 1.5))
    return points[i], axis, radius


def observe_mount(g, chart, head, radius, mount):
    if mount[0] == "head":
        anchor, axis = locate_crown_contact(g, head, radius, mount[1])
        return anchor, axis, radius
    if mount[0] == "body":
        return locate_body_contact(g, chart, mount[1], mount[2], radius)
    return locate_limb_contact(g, chart, mount[1], radius)


def anatomical_surfaces(g, head, radius, x, y):
    """Estimate ordered visible surfaces from the registered native silhouette."""
    longitudinal = g["torso"] - head
    longitudinal /= max(float(np.linalg.norm(longitudinal)), 1e-6)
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
        * posterior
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
    hands = smoothstep(noise, 2 * noise, contrast) * interior
    limb_support = np.maximum(outer, hands)
    face = body + head_support
    limb = body + limb_support
    return {
        "head": face.astype(np.float32),
        "body": body.astype(np.float32),
        "limb": limb.astype(np.float32),
        "native": np.maximum(face, limb).astype(np.float32),
    }
