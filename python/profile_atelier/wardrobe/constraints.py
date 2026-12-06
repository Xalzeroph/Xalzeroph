"""Coupled length and skin constraints in the native anatomical lattice."""

import math
import numpy as np

from .numerics import factor_tridiagonal, solve_factored
from .optics import sample_fields


def rest_curve(path, weight, start, end, target_length):
    """Construct a length-matched initial curve in intrinsic chord coordinates."""
    chord = path[-1] - path[0]
    target = end - start
    norm = float(np.linalg.norm(chord))
    epsilon = np.finfo(float).eps
    if norm <= epsilon:
        # A closed rest path has no chord; use its dominant displacement.
        chord = path[int(np.argmax(np.linalg.norm(path - path[0], axis=1)))] - path[0]
        norm = float(np.linalg.norm(chord))
    u = chord / max(norm, epsilon)
    v = np.array([-u[1], u[0]])
    target_norm = float(np.linalg.norm(target))
    t = target / target_norm if target_norm > epsilon else u
    n = np.array([-t[1], t[0]])
    along = (path - path[0]) @ u / max(norm, epsilon)
    if np.any(np.diff(along) < 0) or along[-1] < 1 - 1e-6:
        along = weight
    baseline = start + along[:, None] * target
    deviation = (path - path[0]) @ v
    deviation -= (1 - weight) * deviation[0] + weight * deviation[-1]
    if np.max(np.abs(deviation)) < 1 / 32:
        deviation = np.sin(np.pi * weight) * target_length

    def shape(amplitude, direction):
        return baseline + (amplitude * deviation)[:, None] * direction

    if target_norm >= target_length - epsilon:
        return start + weight[:, None] * target

    lo, hi = 0.0, target_length / max(float(np.abs(np.diff(deviation)).sum()), epsilon)
    for _ in range(20):
        mid = (lo + hi) / 2
        length = np.linalg.norm(np.diff(shape(mid, n), axis=0), axis=1).sum()
        if length < target_length:
            lo = mid
        else:
            hi = mid
    amplitude = (lo + hi) / 2
    # Preserve the authored bend orientation through time. Independently
    # selecting a mirror image per frame introduces discontinuous flips.
    points = shape(amplitude, n)
    points[0], points[-1] = start, end
    return points


def surface_path(rest, start, end, signed, gradient, compliance):
    """Solve pinned compliant chain constraints with a banded global update."""
    rest = np.asarray(rest, dtype=np.float64)
    start, end = np.asarray(start), np.asarray(end)
    lengths = np.linalg.norm(np.diff(rest, axis=0), axis=1)
    cumulative = np.r_[0.0, np.cumsum(lengths)]
    total = float(cumulative[-1])
    epsilon = np.finfo(float).eps
    if total <= epsilon:
        return np.stack((start, end))

    count = max(3, math.ceil(total) + 1)
    arc = np.unique(np.r_[np.linspace(0, total, count), cumulative])
    path = np.column_stack([np.interp(arc, cumulative, rest[:, k]) for k in range(2)])
    desired = np.diff(arc) * max(1.0, float(np.linalg.norm(end - start)) / total)
    weight = arc / total
    points = rest_curve(path, weight, start, end, float(desired.sum()))
    # A connector may leave the skin to meet an external rigid component.
    # Transport the endpoint clearance continuously along its material arc.
    endpoint_gap = np.minimum(sample_fields(signed, np.stack((start, end))), 0)
    support_floor = (1 - weight[1:-1]) * endpoint_gap[0] + weight[1:-1] * endpoint_gap[1]
    inverse = np.ones(len(points))
    inverse[[0, -1]] = 0
    lam = np.zeros(len(desired))
    softness = compliance * desired**2

    for _ in range(len(points)):
        previous = points.copy()
        delta = np.diff(points, axis=0)
        distance = np.linalg.norm(delta, axis=1)
        normal = delta / np.maximum(distance[:, None], epsilon)
        residual = distance - desired + softness * lam
        # J M^-1 J^T is tridiagonal: adjacent edges share one vertex.
        diagonal = inverse[:-1] + inverse[1:] + softness + epsilon
        adjacent = -inverse[1:-1] * np.sum(normal[:-1] * normal[1:], axis=1)
        factor = factor_tridiagonal(diagonal, adjacent)
        change = solve_factored(factor, adjacent, -residual)
        correction = np.zeros_like(points)
        correction[:-1] -= change[:, None] * normal
        correction[1:] += change[:, None] * normal
        correction *= inverse[:, None]

        # Linearization is accurate for small motions. A decreasing step
        # keeps the elastic residual monotone for highly compressed curves.
        old_error = np.linalg.norm(residual)
        step = 1.0
        for _ in range(12):
            trial = points + step * correction
            trial_residual = (
                np.linalg.norm(np.diff(trial, axis=0), axis=1)
                - desired + softness * (lam + step * change)
            )
            if np.linalg.norm(trial_residual) <= old_error:
                points = trial
                lam += step * change
                break
            step *= 0.5

        interior = points[1:-1]
        gap = np.minimum(sample_fields(signed, interior) - support_floor, 0)
        inward = sample_fields(gradient, interior)
        denominator = np.sum(inward**2, axis=1)
        interior -= (gap / np.maximum(denominator, 1e-6))[:, None] * inward
        if np.max(np.linalg.norm(points - previous, axis=1)) < 1 / 32:
            break
    return points
