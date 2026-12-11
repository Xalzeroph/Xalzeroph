"""Project the galaxy nucleus using the measured NASA accretion-disk optical field."""

import base64
import io
import json
import sys

import cv2
import numpy as np
from PIL import Image

LUMINANCE = np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)


def smoothstep(x):
    t = np.clip(x, 0, 1)
    return t * t * (3 - 2 * t)


def srgb_to_linear(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)


def decode(uri):
    return base64.b64decode(uri.split(",", 1)[1])


def optical_profile(uri, origin):
    """Measure the shadow and spectrum in the delivered relativistic image."""
    with Image.open(io.BytesIO(decode(uri))) as image:
        rgba = np.asarray(image.convert("RGBA"), dtype=np.float32) / 255
    height, width = rgba.shape[:2]
    rgb = srgb_to_linear(rgba[..., :3])
    alpha = rgba[..., 3]
    luminance = rgb @ LUMINANCE
    emission = alpha * luminance**2
    # The luminosity-weighted spectrum describes the actual luminous arcs,
    # without being contaminated by the transparent wings or dark shadow.
    spectrum = np.einsum("hw,hwc->c", emission, rgb)
    spectrum /= spectrum @ LUMINANCE
    y, x = np.ogrid[:height, :width]
    dx = (x + 0.5 - origin[0] * width) / width
    dy = (y + 0.5 - origin[1] * height) / width
    radius = np.hypot(dx, dy)
    aperture = 1 - smoothstep((radius - 0.12) / 0.10)
    brightness = np.sum(emission * luminance) / np.sum(emission)
    darkness = 1 - smoothstep(luminance / (0.20 * brightness))
    weight = alpha**2 * aperture * darkness
    # A uniform circular shadow has E[x²] = R²/4. The horizontal second
    # moment is insensitive to the bright equatorial band crossing it.
    shadow = 2 * np.sqrt(np.sum(weight * dx**2) / np.sum(weight))
    return float(shadow), spectrum


def project_nucleus(image, hole_fraction, optics):
    rgba = np.array(image.convert("RGBA"), copy=True)
    height, width = rgba.shape[:2]
    diameter = min(width, height)
    cx, cy = (width - 1) / 2, (height - 1) / 2
    shadow = hole_fraction * optics[0]
    einstein = shadow * 1.40
    outer = max(hole_fraction * 0.62, 4 * einstein)
    # Only the compact optical support is decoded into linear working pixels
    # and resampled. The untouched spiral arms remain byte-identical before
    # the final WebP encoding.
    half = int(np.ceil(outer * diameter)) + 1
    x0, x1 = max(0, int(cx) - half), min(width, int(cx) + half + 2)
    y0, y1 = max(0, int(cy) - half), min(height, int(cy) + half + 2)
    patch = rgba[y0:y1, x0:x1]
    source = patch.astype(np.float32) / 255
    y, x = np.ogrid[y0:y1, x0:x1]
    dx = (x - cx) / diameter
    dy = (y - cy) / diameter
    radius = np.hypot(dx, dy)
    support = 1 - smoothstep((radius - 2 * einstein) / (outer - 2 * einstein))
    safe = np.maximum(radius, shadow * 0.65)
    factor = 1 - support * einstein**2 / safe**2
    map_x = np.asarray(cx - x0 + diameter * dx * factor, dtype=np.float32)
    map_y = np.asarray(cy - y0 + diameter * dy * factor, dtype=np.float32)
    alpha = source[..., 3:4]
    field = np.concatenate((srgb_to_linear(source[..., :3]) * alpha, alpha), axis=-1)
    lensed = cv2.remap(field, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    a = lensed[..., 3:4]
    rgb = lensed[..., :3] / np.maximum(a, 1e-6)
    # Match the actual disk spectrum in linear light while preserving the
    # stellar texture's luminance and smoothly returning to its own color.
    luminance = (rgb @ LUMINANCE)[..., None]
    delta = luminance * optics[1] - rgb
    amount = (0.64 * (1 - smoothstep((radius - shadow) / (outer - shadow))))[..., None]
    # Bound the chromatic interpolation by the RGB gamut, rather than
    # clipping warm highlights after the fact and changing their luminance.
    gamut = np.min((1 - rgb) / np.maximum(delta, 1e-6), axis=-1, keepdims=True)
    rgb += np.minimum(amount, gamut) * delta
    result = np.concatenate((linear_to_srgb(rgb), a), axis=-1)
    mask = radius < outer
    patch[mask] = np.rint(np.clip(result[mask], 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(rgba)


def encode_projected(uri, hole_fraction, optics):
    original = decode(uri)
    with Image.open(io.BytesIO(original)) as image:
        projected = project_nucleus(image, hole_fraction, optics)

    def encode(quality):
        output = io.BytesIO()
        projected.save(output, "WEBP", quality=quality, method=4)
        return output.getvalue()

    # Spend the existing delivery budget on the highest fitting quality
    # instead of dropping through a coarse sequence of quality levels.
    low, high = 0, 92
    best = encode(low)
    while low <= high:
        quality = (low + high) // 2
        candidate = encode(quality)
        if len(candidate) <= len(original):
            best = candidate
            low = quality + 1
        else:
            high = quality - 1
    return "data:image/webp;base64," + base64.b64encode(best).decode("ascii")


def main():
    request = json.load(sys.stdin)
    optics = optical_profile(request["disk"], request["origin"])
    json.dump(
        {
            key: encode_projected(uri, request["holeFraction"], optics)
            for key, uri in request["galaxy"].items()
        },
        sys.stdout,
        separators=(",", ":"),
    )


if __name__ == "__main__":
    main()
