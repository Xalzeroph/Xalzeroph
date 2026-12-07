"""Optical flow and image-domain differential operators."""

import cv2
import numpy as np
from numpy.typing import NDArray

from .types import FloatArray


def estimate_optical_flow(a: NDArray[np.uint8], b: NDArray[np.uint8]) -> FloatArray:
    # Scale the Farneback window to the silhouette raster.
    window = max(5, (min(a.shape) // 4) | 1)
    return cv2.calcOpticalFlowFarneback(a, b, None, 0.5, 2, window, 3, 5, 1.2, 0)


def sample_fields(field, points):
    coordinates = np.asarray(points, np.float32).reshape(1, -1, 2)
    return cv2.remap(
        field, coordinates, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE
    )[0]


def sample_field(field, point):
    return sample_fields(field, [point])[0]


def rigid_patch(radius):
    """Construct the immutable material sampling lattice for a radius."""
    extent = max(1, int(np.ceil(radius)))
    grid = np.linspace(-radius, radius, 2 * extent + 1, dtype=np.float32)
    x, y = np.meshgrid(grid, grid)
    support = x*x + y*y <= radius**2
    offsets = np.column_stack((x[support], y[support]))
    return offsets, np.exp(-np.sum(offsets**2, axis=1) / radius**2)


def local_rigid_motion(forward, backward, source, target, point, radius, patch):
    """Fit a skin-supported rigid patch; reject inconsistent optical transport."""
    offsets, radial_weight = patch
    positions = offsets + point
    flow = sample_fields(forward, positions)
    mapped = positions + flow
    cycle = flow + sample_fields(backward, mapped)
    cycle_error = np.sum(cycle**2, axis=1)
    weights = (
        sample_fields(source["alpha"], positions)
        * sample_fields(target["alpha"], mapped)
        * radial_weight
        / (cycle_error + 1 / 12)
    ).astype(np.float64)
    if weights.sum() <= np.finfo(np.float32).eps:
        delta = sample_field(forward, point)
        error = delta + sample_field(backward, point + delta)
        return delta, 0.0, float(error @ error + radius**2)

    def fit(w):
        w = w / w.sum()
        a = w @ offsets
        b = w @ (offsets + flow)
        p = offsets - a
        q = offsets + flow - b
        cosine = np.sum(w * np.sum(p * q, axis=1))
        sine = np.sum(w * (p[:, 0] * q[:, 1] - p[:, 1] * q[:, 0]))
        angle = np.arctan2(sine, cosine)
        c, s = np.cos(angle), np.sin(angle)
        rotation = np.array([[c, -s], [s, c]])
        delta = b - rotation @ a
        residual = offsets @ rotation.T + delta - offsets - flow
        return delta, angle, np.sum(residual**2, axis=1)

    _, _, residual = fit(weights)
    scale = max(1 / 12, float(np.median(residual[weights > 0])))
    weights /= 1 + residual / scale
    delta, angle, residual = fit(weights)
    # Weakly observed patches should not dominate the global trajectory.
    support = weights.sum() * (1 / 12) / len(weights)
    error = float(np.average(cycle_error + residual, weights=weights))
    error += (1 - min(1.0, support)) * (1 / 12)
    return delta, float(angle), error


def temporal_surface(neighbor, outward, inward, grid, alpha, other_alpha, gray, other_gray):
    """Pull adjacent depth evidence into the current skin coordinates."""
    mapped = grid + outward

    def warp(field):
        return cv2.remap(
            field, mapped, None, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT
        )

    cycle = outward + warp(inward)
    error = np.sum(cycle**2, axis=2)
    contrast = (gray.astype(np.float32) - warp(other_gray).astype(np.float32)) / 255
    # Spatial and photometric quantization set the two noise scales.
    weight = alpha * warp(other_alpha) / (1 + 12 * error + contrast**2 * 255)
    return warp(neighbor) * weight, weight


def image_gradient(im: FloatArray) -> tuple[FloatArray, FloatArray]:
    im = np.asarray(im, dtype=np.float32)
    return cv2.Sobel(im, cv2.CV_32F, 1, 0, ksize=3, scale=0.125), cv2.Sobel(
        im, cv2.CV_32F, 0, 1, ksize=3, scale=0.125
    )
