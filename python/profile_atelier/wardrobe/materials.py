"""Contact-local shading and Porter-Duff compositing in linear light."""

import cv2
import math
from typing import TYPE_CHECKING
import numpy as np
from PIL import Image, ImageDraw
from .geometry import smoothstep
from .constraints import surface_path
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


def bend_coordinates(coordinates, axis, reach, angle, rigid_parts=()):
    """Transport rigid cross sections along an inextensible circular arc."""
    s, t = coordinates.T
    width = float(np.abs(t).max())
    curvature = angle / reach
    if width > 0:
        # Keep the inner offset curve regular: |curvature * width| < 1.
        curvature = np.tanh(curvature * width) / width
    theta = curvature * s
    longitudinal = s * np.sinc(theta / np.pi) - t * np.sin(theta)
    transverse = (
        0.5 * curvature * s**2 * np.sinc(theta / (2 * np.pi))**2
        + t * np.cos(theta)
    )
    bent = np.column_stack((longitudinal, transverse))
    for start, end, pivot in rigid_parts:
        # Rigid details ride the local cross section without inheriting
        # its stretch: a medal, petal or leaf never bends like its support.
        p, q = pivot
        rotation = curvature * p
        sine, cosine = np.sin(rotation), np.cos(rotation)
        origin = np.array([
            p * np.sinc(rotation / np.pi) - q * sine,
            0.5 * curvature * p**2 * np.sinc(rotation / (2 * np.pi))**2 + q * cosine,
        ])
        transform = np.array([[cosine, -sine], [sine, cosine]])
        bent[start:end] = origin + (coordinates[start:end] - pivot) @ transform.T
    return bent @ axis.T


def resolve_role_palettes(roles, palettes):
    """Resolve appearance identity at the actual integer pigment lattice."""
    resolved = {}
    for role, palette in palettes.items():
        spec = roles[role]
        if not palette or not any(
            part["color"] == "base"
            for accessory in spec["accessories"] for part in accessory["paths"]
        ):
            continue
        base = np.asarray(spec["base"], dtype=np.float32)
        mixed = 255 * linear_to_srgb(
            interpolate_color(
                srgb_to_linear(base / 255),
                srgb_to_linear(np.asarray(palette[:3]) / 255),
                palette[3] / (1 + palette[3]),
            )
        )
        pigment = [int(round(v)) for v in mixed]
        if pigment != spec["base"]:
            resolved[role] = pigment
    return resolved


def prepare_body(im):
    """Share the immutable native pixel state among role-specific layers."""
    native = np.asarray(im, dtype=np.uint8)
    alpha = native[..., 3].astype(np.float32) / 255
    rgb = SRGB8[native[..., :3]] * alpha[..., None]
    return native, alpha, rgb


def composite_accessories(
    context: "WardrobeContext",
    im: Image.Image,
    body,
    role: str,
    pose: AttachmentPose,
    palette: Palette | None,
    density: int,
) -> Image.Image:
    spec = context.style["roles"][role]
    base = palette if palette is not None else spec["base"]
    native, source_alpha, source_rgb = body
    alpha, rgb = source_alpha.copy(), source_rgb.copy()
    changed = np.zeros(alpha.shape, dtype=bool)
    surfaces = pose["surfaces"]
    body_depth = surfaces["native"]
    layers = []

    def add_layer(bounds, coverage, pigment, depth):
        layers.append((bounds, depth, coverage, pigment * coverage[..., None]))

    # Evaluate native occlusion before compositing any accessory; ordering is
    # spatially varying, not a fixed paint order for an entire object.
    for accessory in spec["accessories"]:
        mount = tuple(accessory["anchor"])
        anchor, axis, contact_radius, direction = pose["contacts"][mount]
        hx, hy = (anchor + 0.5) * density - 0.5
        ax, ay = axis
        bx, by = ay, -ax

        r = contact_radius * density * accessory["scale"]
        materials = context.style["materials"]
        supersample = 2
        vertices = accessory["vertices"]
        angle = pose["sway"][accessory["binding"]]
        if accessory["joint"] == "flex":
            u, v = bend_coordinates(
                *accessory["flex_frame"], angle, accessory.get("rigid_parts", ())
            ).T
        elif accessory["joint"] == "hinge":
            cosine, sine = np.cos(angle), np.sin(angle)
            u = vertices[:, 0] * cosine - vertices[:, 1] * sine
            v = vertices[:, 0] * sine + vertices[:, 1] * cosine
        else:
            u, v = vertices.T
        normalized = np.column_stack((bx * u + ax * v, by * u + ay * v))
        # The physical size is fixed in the common reference pose. The
        # registered canvas has a catalog-derived swept ornament margin.
        points = normalized * r + np.array([hx, hy], np.float32)
        face_view = pose.get("face_view") if mount[0] == "face" else None
        if face_view is not None:
            profile, side, eye, reliability = face_view
            # Lens centers use the normalized ocular lattice (-1 and +1).
            # Keep the near lens centered on actual image evidence while
            # the far half recedes from the frontal projection.
            lens_center = np.array([hx, hy]) + side * r * np.array([bx, by])
            target = (eye + 0.5) * density - 0.5
            points += profile * reliability * (target - lens_center)
        # Surface-bound paths use the same native material lattice at every
        # delivery density. Their endpoints are anatomical constraints.
        bound = {}
        for k in accessory["bound_paths"]:
            start, end = accessory["ends"][k : k + 2]
            rest = (points[start:end] + 0.5) / density - 0.5
            first, last = (
                rest[index] if mount is None else pose["contacts"][tuple(mount)][0]
                for index, mount in zip((0, -1), accessory["paths"][k]["bind"])
            )
            chain = surface_path(
                rest, first, last, pose["skin"], pose["skin_gradient"],
                materials[accessory["paths"][k].get("material", accessory["material"])]["flex"],
            )
            bound[k] = (chain + 0.5) * density - 0.5
        extent = np.concatenate([points, *bound.values()]) if bound else points
        stroke = accessory["stroke"] * r
        thickness = max(
            materials[p.get("material", accessory["material"])]["thickness"]
            for p in accessory["paths"]
        )
        halo = math.ceil(stroke / 2 + 4 * max(0.6, thickness * r) + 3)
        x = max(0, math.floor(extent[:, 0].min()) - halo)
        y = max(0, math.floor(extent[:, 1].min()) - halo)
        X = min(im.width, math.ceil(extent[:, 0].max()) + halo + 1)
        Y = min(im.height, math.ceil(extent[:, 1].max()) + halo + 1)
        if X <= x or Y <= y:
            continue
        raster_points = np.rint((points - np.array([x, y], np.float32)) * supersample).astype(
            np.int32
        )
        # Preserve authored detail order within each spatial surface. A strap,
        # temple or rear brim may occupy a different surface from its parent.
        groups = []
        for k, part in enumerate(accessory["paths"]):
            key = (part.get("surface", accessory["surface"]),
                   part.get("material", accessory["material"]),
                   part.get("ocularSide") if face_view is not None else None)
            if groups and groups[-1][0] == key:
                groups[-1][1].append(k)
            else:
                groups.append((key, [k]))
        # The host's contact depth determines the physical layer. Material
        # changes affect shading, not which part paints over its neighbor.
        host_offset = materials[accessory["material"]]["thickness"] * accessory["scale"]
        light = np.array([-direction[0], -direction[1], 1.0])
        light /= np.linalg.norm(light)
        half = light + np.array([0.0, 0.0, 1.0])
        half /= np.linalg.norm(half)
        for (surface, material, ocular_side), indices in groups:
            mat = materials[material]
            sigma = max(0.6, mat["thickness"] * r)
            layer = Image.new("RGBA", ((X - x) * supersample, (Y - y) * supersample))
            d = ImageDraw.Draw(layer)
            for k in indices:
                part = accessory["paths"][k]
                if k in bound:
                    path = np.rint((bound[k] - [x, y]) * supersample).astype(np.int32)
                else:
                    path = raster_points[accessory["ends"][k] : accessory["ends"][k + 1]]
                pts = [tuple(p) for p in path.tolist()]
                pigment = base if part["color"] == "base" else part["color"]
                color = tuple(int(round(v)) for v in pigment) + (255,)
                if part["type"] == "line":
                    d.line(
                        pts, fill=color, width=max(1, round(part["width"] * r * supersample)),
                        joint="curve",
                    )
                else:
                    d.polygon(pts, fill=color)
            pixels = np.asarray(
                layer.resize((X - x, Y - y), Image.Resampling.LANCZOS), dtype=np.uint8
            )
            mask = pixels[..., 3].astype(np.float32) / 255
            if ocular_side is not None:
                profile, side, _, _ = face_view
                # Zero denotes the bridge; both a bridge and the hidden
                # lens lose visibility continuously at a profile view.
                visibility = 1 - profile if ocular_side == 0 else 1 - profile * (1 - side * ocular_side) / 2
                mask = mask * visibility
            depth = cv2.distanceTransform((mask > 0.1).astype(np.uint8), cv2.DIST_L2, 5)
            # A bounded bevel approaches the material thickness rather
            # than growing indefinitely toward the center of a wide piece.
            height = -sigma * np.expm1(-depth / sigma)
            dx, dy = image_gradient(height)
            inv = 1 / np.sqrt(1 + dx**2 + dy**2)
            diffuse = np.clip((-dx * light[0] - dy * light[1] + light[2]) * inv, 0, 1)
            cosine = np.clip((-dx * half[0] - dy * half[1] + half[2]) * inv, 0, 1)
            power = 2 / max(mat["roughness"]**2, 1e-6) - 2
            edge = np.exp(-depth / sigma)
            pigment = SRGB8[pixels[..., :3]]
            pigment = np.clip(
                pigment * (0.75 + 0.25 * diffuse)[..., None]
                + (mat["sheen"] * (1 - mat["roughness"]) * edge * cosine**power)[..., None],
                0, 1,
            )
            q = np.s_[y:Y, x:X]
            native_depth = body_depth[q]
            pixel_depth = 1 / max(1.0, contact_radius * density)
            offset = host_offset
            if surface == "far":
                # Rear pieces must never bleed through an opaque native pixel.
                depth = np.full_like(mask, -offset)
            else:
                surface_name = {"face": "head", "carry": "body"}.get(mount[0], mount[0])
                depth = surfaces[surface_name][q] + offset
                if mount[0] == "head":
                    yy, xx = np.ogrid[y:Y, x:X]
                    hx0, hy0 = (pose["head"] + 0.5) * density - 0.5
                    lateral = ((xx - hx0) * bx + (yy - hy0) * by) / (
                        max(1.0, pose["radius"] * density)
                    )
                    depth -= np.maximum(0.0, np.abs(lateral) - 1.0)
            if surface == "far":
                visibility = np.zeros_like(mask)
            else:
                # Near pieces remain fully visible on their own surface;
                # a distinct anatomical layer may occlude them.
                # Resolve the foreground anatomical layer before painting.
                # The transition covers the raster footprint, not an extra
                # positive depth bias that lets a badge cover a hand.
                gap = native_depth - surfaces[surface_name][q]
                visibility = 1 - smoothstep(offset, offset + pixel_depth / 2, gap)
                if mount[0] == "head":
                    visibility *= smoothstep(-pixel_depth, 0, depth - native_depth)
            front = mask * visibility
            back = np.divide(mask - front, 1 - front, out=np.zeros_like(front), where=front < 1)
            bounds = (x, y, X, Y)
            add_layer(bounds, back, pigment, np.minimum(depth, np.nextafter(native_depth, -np.inf)))
            add_layer(bounds, front, pigment, np.maximum(depth, np.nextafter(native_depth, np.inf)))
            if surface == "near":
                # Only the portion actually in front of the skin can cast
                # a contact shadow. Blur the visible source, not hidden ink.
                cast = cv2.GaussianBlur(front, (0, 0), sigma) * (1 - mask) * visibility
                shadow = cast * (1 - mat["roughness"])
                rgb[q] *= (1 - shadow)[..., None]
                changed[q] |= (shadow > 0) & (alpha[q] > 0)
            changed[q] |= (front > 0) | ((back > 0) & (alpha[q] < 1))

    # Resolve only pixels covered by an accessory rectangle. The sweep
    # partitions the union into disjoint tiles with a constant active layer set.
    if not layers:
        return im
    x_edges = sorted({v for (x, _, X, _), *_ in layers for v in (x, X)})
    for left, right in zip(x_edges, x_edges[1:]):
        active = [layer for layer in layers if layer[0][0] <= left < layer[0][2]]
        y_edges = sorted({v for (_, y, _, Y), *_ in active for v in (y, Y)})
        for top, bottom in zip(y_edges, y_edges[1:]):
            tile = np.s_[top:bottom, left:right]
            if not changed[tile].any():
                continue
            depths = [body_depth[tile]]
            opacities = [alpha[tile].copy()]
            colors = [rgb[tile].copy()]
            for (x, y, _, Y), depth, opacity, color in active:
                if y <= top < Y:
                    patch = np.s_[top - y:bottom - y, left - x:right - x]
                    depths.append(depth[patch])
                    opacities.append(opacity[patch])
                    colors.append(color[patch])
            depths = np.stack(depths)
            opacities = np.stack(opacities)
            colors = np.stack(colors)
            order = np.argsort(depths, axis=0, kind="stable")
            yy, xx = np.indices(depths.shape[1:])
            out_alpha = np.zeros_like(opacities[0])
            out_rgb = np.zeros_like(colors[0])
            for index in order:
                opacity = opacities[index, yy, xx]
                out_rgb = colors[index, yy, xx] + out_rgb * (1 - opacity[..., None])
                out_alpha = opacity + out_alpha * (1 - opacity)
            alpha[tile] = out_alpha
            rgb[tile] = out_rgb
    # Preserve the native bytes exactly wherever no accessory contributes.
    out = native.copy()
    a = alpha[changed]
    color = rgb[changed] / np.maximum(a[:, None], 1e-7)
    out[changed, :3] = np.rint(linear_to_srgb(color) * 255).astype(np.uint8)
    out[changed, 3] = np.rint(np.clip(a, 0, 1) * 255).astype(np.uint8)
    return Image.fromarray(out, "RGBA")

if __name__ == "__main__":
    import json
    import sys
    from pathlib import Path

    catalog = json.loads(
        (Path(sys.argv[1]) / "assets/naiwa/appearance.json").read_text(encoding="utf-8")
    )
    json.dump(resolve_role_palettes(catalog["roles"], json.load(sys.stdin)), sys.stdout)
