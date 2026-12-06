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
    surfaces = {
        name: cv2.resize(field, (im.width, im.height), interpolation=cv2.INTER_LINEAR)
        for name, field in pose["surfaces"].items()
    }
    body_depth = surfaces["native"]
    layers = []

    def add_layer(q, coverage, pigment, depth):
        opacity = np.zeros_like(alpha)
        opacity[q] = coverage
        color = np.zeros_like(rgb)
        color[q] = pigment * coverage[..., None]
        order = np.full_like(alpha, -np.inf)
        order[q] = depth
        layers.append((order, opacity, color))

    # Evaluate native occlusion before compositing any accessory; ordering is
    # spatially varying, not a fixed paint order for an entire object.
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
        angle = pose["sway"][mount, accessory["material"]] * accessory["bend"]
        cosine, sine = np.cos(angle), np.sin(angle)
        u = vertices[:, 0] * cosine - vertices[:, 1] * sine
        v = vertices[:, 0] * sine + vertices[:, 1] * cosine
        normalized = np.column_stack((bx * u + ax * v, by * u + ay * v))
        # The physical size is fixed in the common reference pose. The
        # registered canvas has a catalog-derived swept ornament margin.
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
        native_depth = body_depth[q]
        pixel_depth = 1 / max(1.0, contact_radius * density)
        offset = max(pixel_depth, mat["thickness"])
        if accessory["surface"] == "far":
            depth = np.full_like(coverage, -offset)
        else:
            depth = surfaces[mount[0]][q] + offset
            if mount[0] == "head":
                yy, xx = np.ogrid[y:Y, x:X]
                hx0, hy0 = (pose["head"] + 0.5) * density - 0.5
                lateral = ((xx - hx0) * bx + (yy - hy0) * by) / (
                    max(1.0, pose["radius"] * density)
                )
                # A crown attachment wraps away from the near head surface.
                depth -= np.maximum(0.0, np.abs(lateral) - 1.0)
        visibility = smoothstep(-pixel_depth, pixel_depth, depth - native_depth)
        front = coverage * visibility
        # Split opacity without changing the total coverage in empty space.
        back = np.divide(
            coverage - front, 1 - front, out=np.zeros_like(front), where=front < 1
        )
        pigment = srgb_to_linear(pixels[..., :3])
        add_layer(q, back, pigment, np.minimum(depth, native_depth - pixel_depth))
        add_layer(q, front, pigment, np.maximum(depth, native_depth + pixel_depth))
        if accessory["surface"] == "near":
            cast = cv2.GaussianBlur(mask, (0, 0), sigma) * (1 - mask) * visibility
            shadow = cast * (1 - mat["roughness"])
            rgb[q] *= (1 - shadow)[..., None]
            changed[q] |= (shadow > 0) & (alpha[q] > 0)
        changed[q] |= (front > 0) | ((back > 0) & (alpha[q] < 1))

    # Porter-Duff source-over in local depth order, including inter-ornament
    # intersections and the native sprite's antialiased silhouette.
    layers.append((body_depth, alpha, rgb))
    depths = np.stack([layer[0] for layer in layers])
    opacities = np.stack([layer[1] for layer in layers])
    colors = np.stack([layer[2] for layer in layers])
    order = np.argsort(depths, axis=0, kind="stable")
    yy, xx = np.indices(alpha.shape)
    alpha = np.zeros_like(alpha)
    rgb = np.zeros_like(rgb)
    for index in order:
        opacity = opacities[index, yy, xx]
        rgb = colors[index, yy, xx] + rgb * (1 - opacity[..., None])
        alpha = opacity + alpha * (1 - opacity)
    # Preserve the native bytes exactly wherever no accessory contributes.
    out = native.copy()
    a = alpha[changed]
    color = rgb[changed] / np.maximum(a[:, None], 1e-7)
    out[changed, :3] = np.rint(linear_to_srgb(color) * 255).astype(np.uint8)
    out[changed, 3] = np.rint(np.clip(a, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")
