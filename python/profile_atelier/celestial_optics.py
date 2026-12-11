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


def shadow_outline(alpha, luminance, brightness, origin, shadow):
    """Fit the unobscured dark silhouette above and below the foreground disk."""
    height, width = alpha.shape
    cx, cy = origin[0] * width, origin[1] * height
    column = int(cx)
    dark = (alpha > 0.7) & (luminance < 0.20 * brightness)
    # Measure only the contiguous dark span containing the optical axis.
    # Rows crossed by the luminous foreground disk disappear from the fit.
    left_columns = np.arange(column + 1)
    right_columns = np.arange(column, width)
    left = np.max(np.where(~dark[:, :column + 1], left_columns, -1), axis=1) + 1
    right = np.min(np.where(~dark[:, column:], right_columns, width), axis=1)
    y = np.arange(height) + 0.5 - cy
    half = (right - left) / 2
    rows = dark[:, column] & (np.abs(y) < shadow * width) & (half > 0)
    rx = ry = shadow * width
    dx = dy = 0.0
    if np.count_nonzero(rows) >= 3:
        # For an axis-aligned ellipse, squared chord half-width is quadratic
        # in row position; extrapolate the hidden equatorial silhouette.
        scale = shadow * width
        v = y[rows] / scale
        a, b, c = np.linalg.lstsq(
            np.column_stack((np.ones_like(v), v, v * v)),
            (half[rows] / scale) ** 2, rcond=None,
        )[0]
        if c < 0 and a - b * b / (4 * c) > 0:
            radius = np.sqrt(a - b * b / (4 * c))
            rx = float(radius * scale)
            ry = float(radius * scale / np.sqrt(-c))
            dx = float(np.median((left[rows] + right[rows]) / 2 - cx))
            dy = float(-b / (2 * c) * scale)
    # Half a source texel of coverage closes the lateral subpixel seam.
    # Feather exclusively outside that contour, never inside the shadow.
    rx += 0.5
    feather = 1 / min(rx, ry)
    return {"x": dx / width, "y": dy / height,
            "rx": rx / width, "ry": ry / height, "feather": feather}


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
    outline = shadow_outline(alpha, luminance, brightness, origin, shadow)
    return float(shadow), spectrum, outline


def lens_factor(radius, shadow, outer):
    einstein = shadow * 1.40
    support = 1 - smoothstep((radius - 2 * einstein) / (outer - 2 * einstein))
    safe = np.maximum(radius, shadow * 0.65)
    return 1 - support * einstein**2 / safe**2


def clarify_spiral_arms(image):
    """Recover the source dust lanes and arm contrast without drawing new arms."""
    rgba = np.asarray(image.convert("RGBA"), dtype=np.float32) / 255
    alpha = rgba[..., 3]
    rgb = srgb_to_linear(rgba[..., :3])
    luminance = rgb @ LUMINANCE
    height, width = luminance.shape
    scale = min(height, width)
    # Normalized convolution avoids a dark halo at the transparent boundary.
    sigma = scale * 0.025
    local = cv2.GaussianBlur(luminance * alpha, (0, 0), sigma)
    coverage = cv2.GaussianBlur(alpha, (0, 0), sigma)
    local /= np.maximum(coverage, 1e-6)
    y, x = np.ogrid[:height, :width]
    radius = np.hypot(x + 0.5 - width / 2, y + 0.5 - height / 2) / scale
    arms = smoothstep((radius - 0.09) / 0.12) * (1 - smoothstep((radius - 0.40) / 0.12))
    detail = np.log((luminance + 0.025) / (local + 0.025))
    gain = np.exp(0.65 * arms * detail)
    gain = np.minimum(gain, 1 / np.maximum(rgb.max(axis=-1), 1e-6))
    enhanced = linear_to_srgb(rgb * gain[..., None])
    return Image.fromarray(np.rint(np.concatenate((enhanced, alpha[..., None]), axis=-1) * 255).astype(np.uint8))


def project_nucleus(image, hole_fraction, optics):
    rgba = np.array(clarify_spiral_arms(image), copy=True)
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
    factor = lens_factor(radius, shadow, outer)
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
    gamut = np.min(
        np.where(delta > 0, (1 - rgb) / np.maximum(delta, 1e-6), np.inf),
        axis=-1, keepdims=True,
    )
    rgb += np.clip(amount, 0, np.maximum(gamut, 0)) * delta
    result = np.concatenate((linear_to_srgb(rgb), a), axis=-1)
    mask = radius < outer
    patch[mask] = np.rint(np.clip(result[mask], 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(rgba)


def encode_with_budget(projected, original):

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


def encode_projected(uri, hole_fraction, optics):
    original = decode(uri)
    with Image.open(io.BytesIO(original)) as image:
        projected = project_nucleus(image, hole_fraction, optics)
    return encode_with_budget(projected, original)


def project_sky(request):
    """Remap the observed sky in screen coordinates, before foreground compositing."""
    original = decode(request["texture"])
    with Image.open(io.BytesIO(original)) as image:
        rgb = np.array(image.convert("RGB"), copy=True)
    height, width = rgb.shape[:2]
    view_width, view_height = request["viewport"]
    center_x, center_y = request["center"]
    hole_width = request["holeWidth"]
    shadow = request["shadow"] * hole_width
    outer = max(hole_width * 0.62, 4 * shadow * 1.40)
    sx, sy = view_width / width, view_height / height
    cx, cy = center_x / sx - 0.5, center_y / sy - 0.5
    x0 = max(0, int(np.floor(cx - outer / sx)) - 1)
    x1 = min(width, int(np.ceil(cx + outer / sx)) + 2)
    y0 = max(0, int(np.floor(cy - outer / sy)) - 1)
    y1 = min(height, int(np.ceil(cy + outer / sy)) + 2)
    patch = rgb[y0:y1, x0:x1]
    y, x = np.ogrid[y0:y1, x0:x1]
    dx, dy = (x - cx) * sx, (y - cy) * sy
    radius = np.hypot(dx, dy)
    factor = lens_factor(radius, shadow, outer)
    map_x = np.asarray(cx - x0 + dx * factor / sx, dtype=np.float32)
    map_y = np.asarray(cy - y0 + dy * factor / sy, dtype=np.float32)
    field = srgb_to_linear(patch.astype(np.float32) / 255)
    lensed = cv2.remap(field, map_x, map_y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
    mask = radius < outer
    patch[mask] = np.rint(linear_to_srgb(lensed[mask]) * 255).astype(np.uint8)
    texture = encode_with_budget(Image.fromarray(rgb), original)
    print(json.dumps({"celestial_sky": {
        "viewport": request["viewport"], "support_px": outer,
        "affected_pixels": int(mask.sum()), "source_bytes": len(original),
        "delivered_bytes": len(decode(texture)),
        "peak_displacement_px": float(np.max(np.abs(1 - factor) * radius)),
    }}, separators=(",", ":")), file=sys.stderr)
    return {"texture": texture, "support": outer}


def read_animation(uri):
    with Image.open(io.BytesIO(decode(uri))) as image:
        frames, durations = [], []
        for index in range(image.n_frames):
            image.seek(index)
            frame = np.asarray(image.convert("RGBA"), dtype=np.float32) / 255
            alpha = frame[..., 3:4]
            frames.append(np.concatenate((srgb_to_linear(frame[..., :3]) * alpha, alpha), axis=-1))
            durations.append(image.info.get("duration", 0))
    return np.stack(frames), durations


def transition_energy(first, second):
    return np.sqrt(np.mean((first - second) ** 2, axis=(-3, -2, -1)))


def encode_animation(frames, durations, budget):
    alpha = np.clip(frames[..., 3:4], 0, 1)
    rgb = linear_to_srgb(frames[..., :3] / np.maximum(alpha, 1e-6))
    pixels = np.rint(np.concatenate((rgb, alpha), axis=-1) * 255).astype(np.uint8)
    images = [Image.fromarray(frame) for frame in pixels]
    # An unchanged source remains the authority if a replacement cannot fit
    # the existing delivery budget without sacrificing reasonable quality.
    for quality in (88, 80, 72):
        output = io.BytesIO()
        images[0].save(
            output, "WEBP", save_all=True, append_images=images[1:],
            duration=durations, loop=0, quality=quality, method=4,
            background=(0, 0, 0, 0),
        )
        encoded = output.getvalue()
        if len(encoded) <= budget:
            return "data:image/webp;base64," + base64.b64encode(encoded).decode("ascii")
    return None


def clarify_disk_motion(frames, durations):
    """Amplify existing moving plasma texture, not the global disk silhouette."""
    alpha = frames[..., 3:4]
    radiance = frames[..., :3] / np.maximum(alpha, 1e-6)
    luminance = radiance @ LUMINANCE
    timing = np.asarray(durations, dtype=np.float32)
    timing /= timing.sum()
    mean = np.einsum("t,thw->hw", timing, luminance)
    # Work in log luminance to keep faint arcs and highlights balanced.
    residual = np.log((luminance + 0.035) / (mean[None, ...] + 0.035))
    # Suppress transparent edges and the dark silhouette; emphasize only
    # resolved emission and the source's actual time-varying filaments.
    emission = smoothstep((mean - 0.035) / 0.20)[None, ...]
    coverage = smoothstep((alpha[..., 0] - 0.30) / 0.50)
    gain = np.exp(0.60 * residual * emission * coverage)
    # Limit chromatic clipping and leave the native alpha geometry untouched.
    gain = np.minimum(gain, 1 / np.maximum(radiance.max(axis=-1), 1e-6))
    result = frames.copy()
    result[..., :3] *= gain[..., None]
    return result


def prepare_disk(disk):
    source = disk["motion"]
    frames, durations = read_animation(source)
    energy = transition_energy(frames[:-1], frames[1:])
    typical = float(np.median(energy))
    upper = float(np.quantile(energy, 0.90))
    seam = float(transition_energy(frames[-1], frames[0]))
    original_bytes = len(decode(source))
    # Measure the time-averaged actual emission spectrum, preserving the
    # original fixed-view shadow calibration independently.
    alpha = frames[..., 3:4]
    radiance = frames[..., :3] / np.maximum(alpha, 1e-6)
    luminance = radiance @ LUMINANCE
    exposure = np.asarray(durations, dtype=np.float32)
    exposure /= exposure.sum()
    emission = alpha[..., 0] * luminance**2 * exposure[:, None, None]
    spectrum = np.einsum("thw,thwc->c", emission, radiance, optimize=True)
    spectrum /= spectrum @ LUMINANCE
    metrics = {
        "frames": len(frames), "duration_ms": sum(durations),
        "median_step": typical, "p90_step": upper, "source_seam": seam,
        "delivered_seam": seam, "source_bytes": original_bytes,
        "delivered_bytes": original_bytes, "overlap": 0,
    }
    if len(frames) >= 8 and seam > 1.25 * max(upper, 1e-6):
        # Crossfade the end into the beginning over the number of native
        # frames implied by the observed seam energy. All non-overlapping
        # frames retain their ordering and original cadence.
        overlap = min(len(frames) // 4, max(3, int(np.ceil(seam / max(typical, 1e-6))) + 1))
        weight = smoothstep(np.linspace(0, 1, overlap, dtype=np.float32))[:, None, None, None]
        blended = frames[-overlap:] * (1 - weight) + frames[:overlap] * weight
        cycle = np.concatenate((frames[overlap:-overlap], blended), axis=0)
        timing = durations[overlap:]
        candidate = encode_animation(cycle, timing, original_bytes)
        if candidate is not None:
            delivered, delivered_timing = read_animation(candidate)
            delivered_energy = transition_energy(delivered, np.roll(delivered, -1, axis=0))
            if float(delivered_energy.max()) < max(seam, float(energy.max())):
                source = candidate
                metrics.update({
                    "frames": len(delivered), "duration_ms": sum(delivered_timing),
                    "delivered_seam": float(delivered_energy[-1]),
                    "delivered_peak_step": float(delivered_energy.max()),
                    "delivered_bytes": len(decode(candidate)), "overlap": overlap,
                })
    base_frames, base_timing = (frames, durations) if source == disk["motion"] else read_animation(source)
    enhanced = clarify_disk_motion(base_frames, base_timing)
    candidate = encode_animation(enhanced, base_timing, int(original_bytes * 1.20))
    if candidate is not None:
        delivered, delivered_timing = read_animation(candidate)
        motion_energy = transition_energy(delivered, np.roll(delivered, -1, axis=0))
        metrics.update({
            "motion_detail_enhanced": True,
            "delivered_bytes": len(decode(candidate)),
            "delivered_seam": float(motion_energy[-1]),
            "delivered_median_step": float(np.median(motion_energy)),
        })
        source = candidate
    else:
        metrics["motion_detail_enhanced"] = False
    print(json.dumps({"celestial_disk": metrics}, separators=(",", ":")), file=sys.stderr)
    return {"still": disk["still"], "motion": source}, spectrum


def main():
    request = json.load(sys.stdin)
    if "texture" in request:
        json.dump(project_sky(request), sys.stdout, separators=(",", ":"))
        return
    disk, spectrum = prepare_disk(request["disk"])
    shadow, _, outline = optical_profile(disk["still"], request["origin"])
    print(json.dumps({"celestial_shadow": outline}, separators=(",", ":")), file=sys.stderr)
    optics = (shadow, spectrum)
    json.dump(
        {
            "galaxy": {
                key: encode_projected(uri, request["holeFraction"], optics)
                for key, uri in request["galaxy"].items()
            },
            "blackHole": disk,
            "shadow": shadow,
            "outline": outline,
        },
        sys.stdout,
        separators=(",", ":"),
    )


if __name__ == "__main__":
    main()
