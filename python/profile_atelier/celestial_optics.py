"""Bake the compact, co-rotating nuclear optical field into the galaxy textures."""

import base64
import io
import json
import sys

import cv2
import numpy as np
from PIL import Image


def smoothstep(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def srgb_to_linear(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)


def project_nucleus(image, hole_fraction):
    rgba = np.asarray(image.convert("RGBA"), dtype=np.float32) / 255
    height, width = rgba.shape[:2]
    diameter = min(width, height)
    cx, cy = (width - 1) / 2, (height - 1) / 2
    y, x = np.ogrid[:height, :width]
    dx = (x - cx) / diameter
    dy = (y - cy) / diameter
    radius = np.hypot(dx, dy)
    # The original simulation's resolved shadow is about 1/10 of its crop width.
    # Use a compact point-mass lens in the co-rotating disk plane. Radial symmetry
    # commutes with the existing rigid pattern rotation; inclination is applied later.
    shadow = hole_fraction * 0.10
    einstein = shadow * 1.40
    outer = hole_fraction * 0.62
    support = 1 - smoothstep((radius - 2 * einstein) / (outer - 2 * einstein))
    safe = np.maximum(radius, shadow * 0.65)
    factor = 1 - support * einstein**2 / safe**2
    map_x = np.asarray(cx + diameter * dx * factor, dtype=np.float32)
    map_y = np.asarray(cy + diameter * dy * factor, dtype=np.float32)
    # Remap linear premultiplied radiance rather than straight-alpha sRGB.
    alpha = rgba[..., 3:4]
    field = np.concatenate((srgb_to_linear(rgba[..., :3]) * alpha, alpha), axis=-1)
    lensed = cv2.remap(field, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    a = lensed[..., 3:4]
    rgb = lensed[..., :3] / np.maximum(a, 1e-6)
    # A smooth nuclear chromatic adaptation removes the cyan exposure seam.
    # Preserve local luminance and dust-lane variation; use the warm disk spectrum
    # only close to the resolved nucleus, without adding a synthetic luminous ring.
    weights = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
    warmth = srgb_to_linear(np.array([1.0, 0.88, 0.74], dtype=np.float32))
    warmth /= warmth @ weights
    luminance = (rgb @ weights)[..., None]
    amount = (0.64 * (1 - smoothstep((radius - shadow) / (outer - shadow))))[..., None]
    rgb += amount * (luminance * warmth - rgb)
    result = np.concatenate((linear_to_srgb(rgb), a), axis=-1)
    # Outside the compact optical support the source pixels remain unchanged.
    result[radius >= outer] = rgba[radius >= outer]
    return Image.fromarray(np.rint(np.clip(result, 0, 1) * 255).astype(np.uint8))


def encode_projected(uri, hole_fraction):
    original = base64.b64decode(uri.split(",", 1)[1])
    with Image.open(io.BytesIO(original)) as image:
        projected = project_nucleus(image, hole_fraction)
    # Prefer the original encoded-byte budget for each delivered image.
    for quality in (92, 86, 78, 68, 52, 36, 20, 0):
        output = io.BytesIO()
        projected.save(output, "WEBP", quality=quality, method=4)
        encoded = output.getvalue()
        if len(encoded) <= len(original):
            break
    return "data:image/webp;base64," + base64.b64encode(encoded).decode("ascii")


def main():
    request = json.load(sys.stdin)
    json.dump(
        {key: encode_projected(uri, request["holeFraction"]) for key, uri in request["galaxy"].items()},
        sys.stdout,
        separators=(",", ":"),
    )


if __name__ == "__main__":
    main()
