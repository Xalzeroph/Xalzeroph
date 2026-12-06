"""Contact-local shading and Porter-Duff compositing in linear light."""

import cv2
import math
from typing import TYPE_CHECKING
import numpy as np
from PIL import Image, ImageDraw
from .geometry import smoothstep
from .optics import image_gradient
from .types import AttachmentPose, Palette

if TYPE_CHECKING:
    from .context import WardrobeContext


def interpolate_color(a, b, t):
    a, b = np.asarray(a, dtype=np.float32), np.asarray(b, dtype=np.float32)
    return a + (b - a) * np.asarray(t)[..., None]


def srgb_to_linear(x):
    x = np.asarray(x, dtype=np.float32)
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def linear_to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, 12.92 * x, 1.055 * x ** (1 / 2.4) - 0.055)


SRGB8 = srgb_to_linear(np.arange(256, dtype=np.float32) / 255)


def composite_accessories(
    context: "WardrobeContext",
    im: Image.Image,
    role: str,
    pose: AttachmentPose,
    palette: Palette | None,
    density: int,
) -> Image.Image:
    spec = context.style["roles"][role]
    base = np.asarray(spec["base"], dtype=np.float32)
    if palette:
        base = 255 * linear_to_srgb(
            interpolate_color(
                srgb_to_linear(base / 255),
                srgb_to_linear(np.asarray(palette[:3]) / 255),
                palette[3] / (1 + palette[3]),
            )
        )
    native = np.asarray(im, dtype=np.uint8)
    alpha = native[..., 3].astype(np.float32) / 255
    rgb = SRGB8[native[..., :3]] * alpha[..., None]
    changed = np.zeros(alpha.shape, dtype=bool)
    # Rear objects use under-compositing. Front objects use source-over.
    # Neither path requantizes the native raster between ornaments.
    for accessory in spec["accessories"]:
        mount = tuple(accessory["anchor"])
        anchor, axis, contact_radius, direction = pose["contacts"][mount]
        hx, hy = (anchor + 0.5) * density - 0.5
        ax, ay = axis
        bx, by = ay, -ax

        r = contact_radius * density * accessory["scale"]
        mat = context.style["materials"][accessory["material"]]
        supersample = 2
        vertices = accessory["vertices"]
        u = vertices[:, 0] - pose["sway"] * mat["flex"] * accessory["bend"] * 0.32
        v = vertices[:, 1]
        normalized = np.column_stack((bx * u + ax * v, by * u + ay * v))
        # Fit the accessory, never the original frog, within the original
        # swept envelope. Stroke support participates in the same bound.
        edge = accessory["stroke"] / 2
        lo = normalized.min(axis=0) - edge
        hi = normalized.max(axis=0) + edge
        for available, extent in (
            (hx, -lo[0]),
            (im.width - 1 - hx, hi[0]),
            (hy, -lo[1]),
            (im.height - 1 - hy, hi[1]),
        ):
            if extent > 0:
                r = min(r, max(0.0, available) / extent)
        if r <= 0:
            continue
        points = normalized * r + np.array([hx, hy], np.float32)
        stroke = accessory["stroke"] * r
        sigma = max(0.6, mat["thickness"] * r)
        halo = math.ceil(stroke / 2 + 4 * sigma + 3)
        x = max(0, math.floor(points[:, 0].min()) - halo)
        y = max(0, math.floor(points[:, 1].min()) - halo)
        X = min(im.width, math.ceil(points[:, 0].max()) + halo + 1)
        Y = min(im.height, math.ceil(points[:, 1].max()) + halo + 1)
        if X <= x or Y <= y:
            continue
        layer = Image.new("RGBA", ((X - x) * supersample, (Y - y) * supersample))
        d = ImageDraw.Draw(layer)
        raster_points = np.rint((points - np.array([x, y], np.float32)) * supersample).astype(
            np.int32
        )
        for k, part in enumerate(accessory["paths"]):
            pts = [
                tuple(p)
                for p in raster_points[accessory["ends"][k] : accessory["ends"][k + 1]].tolist()
            ]
            pigment = base if part["color"] == "base" else part["color"]
            color = tuple(int(round(v)) for v in pigment) + (255,)
            if part["type"] == "line":
                d.line(
                    pts,
                    fill=color,
                    width=max(1, round(part["width"] * r * supersample)),
                    joint="curve",
                )
            else:
                d.polygon(pts, fill=color)
        pixels = (
            np.asarray(layer.resize((X - x, Y - y), Image.Resampling.LANCZOS), dtype=np.float32)
            / 255
        )
        mask = pixels[..., 3]
        depth = cv2.distanceTransform((mask > 0.1).astype(np.uint8), cv2.DIST_L2, 5)
        dx, dy = image_gradient(depth)
        bevel = np.clip(1 - 0.26 * (dx * direction[0] + dy * direction[1]), 0.65, 1.25)
        pixels[..., :3] = np.clip(
            pixels[..., :3] * bevel[..., None]
            + (0.13 * mat["sheen"] * np.exp(-depth / max(0.5, density * 0.5)))[..., None],
            0,
            1,
        )
        q = np.s_[y:Y, x:X]
        coverage = mask
        rear = accessory["depth"] == "rear"
        cast = None if rear else cv2.GaussianBlur(mask, (0, 0), sigma) * (1 - mask)
        if mount[0] != "head":
            hx0, hy0 = (pose["head"] + 0.5) * density - 0.5
            yy, xx = np.ogrid[y:Y, x:X]
            guard = smoothstep(
                0.8, 1.2, np.hypot(xx - hx0, yy - hy0) / max(1.0, pose["radius"] * density)
            )
            coverage = coverage * guard
            if cast is not None:
                cast *= guard
        a = alpha[q]
        p = rgb[q]
        pigment = srgb_to_linear(pixels[..., :3])
        if rear:
            # Porter-Duff destination-over: the native silhouette
            # occludes rear ornaments exactly once, including soft edges.
            contribution = coverage * (1 - a)
            p += pigment * contribution[..., None]
            a += contribution
            changed[q] |= contribution > 0
        else:
            shadow = cast * (1 - mat["roughness"])
            p *= ((1 - shadow) * (1 - coverage))[..., None]
            p += pigment * coverage[..., None]
            a += coverage * (1 - a)
            changed[q] |= (coverage > 0) | ((shadow > 0) & (a > 0))
    # Preserve the native bytes exactly wherever no accessory contributes.
    out = native.copy()
    a = alpha[changed]
    color = rgb[changed] / np.maximum(a[:, None], 1e-7)
    out[changed, :3] = np.rint(linear_to_srgb(color) * 255).astype(np.uint8)
    out[changed, 3] = np.rint(np.clip(a, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")
