"""Length-constrained paths on an estimated visible skin surface."""

import math
import numpy as np

from .optics import sample_fields


def surface_path(rest, start, end, signed, gradient, compliance):
    """Solve a pinned, compliant planar chain with unilateral skin contact."""
    rest = np.asarray(rest, dtype=np.float64)
    start, end = np.asarray(start), np.asarray(end)
    edges = np.diff(rest, axis=0)
    lengths = np.linalg.norm(edges, axis=1)
    cumulative = np.r_[0.0, np.cumsum(lengths)]
    total = float(cumulative[-1])
    if total <= np.finfo(float).eps:
        return np.stack((start, end))
    # Subdivide on the native anatomical lattice, not delivery pixels.
    count = max(2, math.ceil(total) + 1)
    arc = np.unique(np.r_[np.linspace(0, total, count), cumulative])
    path = np.column_stack([np.interp(arc, cumulative, rest[:, k]) for k in range(2)])
    weight = arc / total
    chord = rest[-1] - rest[0]
    target = end - start
    norm = float(np.linalg.norm(chord))
    if norm > np.finfo(float).eps:
        u = chord / norm
        v = np.array([-u[1], u[0]])
        t = target / max(float(np.linalg.norm(target)), np.finfo(float).eps)
        n = np.array([-t[1], t[0]])
        deviation = (path - rest[0]) @ v
        points = start + weight[:, None] * target + deviation[:, None] * n
    else:
        points = start + weight[:, None] * target
    desired = np.diff(arc) * max(1.0, float(np.linalg.norm(target)) / total)
    inverse = np.ones(len(points))
    inverse[[0, -1]] = 0
    lam = np.zeros(len(desired))
    # Static XPBD-style compliance in normalized chain length units.
    softness = compliance * desired**2

    # Alternating independent edges avoid a dense constraint matrix.
    # A traversal budget proportional to chain length propagates root motion.
    for _ in range(len(points)):
        previous = points.copy()
        for parity in (0, 1):
            i = np.arange(parity, len(desired), 2)
            delta = points[i + 1] - points[i]
            distance = np.linalg.norm(delta, axis=1)
            normal = delta / np.maximum(distance[:, None], np.finfo(float).eps)
            change = -(distance - desired[i] + softness[i] * lam[i]) / (
                inverse[i] + inverse[i + 1] + softness[i] + np.finfo(float).eps
            )
            lam[i] += change
            points[i] -= inverse[i, None] * change[:, None] * normal
            points[i + 1] += inverse[i + 1, None] * change[:, None] * normal
        interior = points[1:-1]
        if len(interior):
            gap = np.minimum(sample_fields(signed, interior), 0)
            normal = sample_fields(gradient, interior)
            denominator = np.sum(normal**2, axis=1)
            interior -= (gap / np.maximum(denominator, 1e-6))[:, None] * normal
        if np.max(np.linalg.norm(points - previous, axis=1)) < 1 / 32:
            break
    return points
