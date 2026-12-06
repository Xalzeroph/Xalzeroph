"""Encode sparse texture requests under a display-domain error bound."""

import hashlib
import io
import math
import numpy as np
from PIL import Image, ImageChops, ImageStat
from .context import WardrobeContext
from .frames import read_registered_frame
from .packing import pack_texture_cells
from .types import EncodedTexture, TextureRequest


def encode_texture_request(
    context: WardrobeContext, item: tuple[str, TextureRequest]
) -> EncodedTexture:
    key, request = item
    role, name, indices = request["role"], request["name"], request["indices"]
    c = context.clips[name]
    frames = [
        read_registered_frame(context, role, name, i, request["palette"])
        for i in indices
    ]
    # A shared contact-registered bounding rectangle, not independently
    # re-centered crops. Keep a transparent texel guard against filtering.
    master = c["rasterScale"]
    # The master retains every source sample. Delivery chooses the closest
    # high-DPI lattice that is indistinguishable at the requested display
    # scale within the source motion descriptor's own quantization noise.
    pixel_need = request["pixelNeed"]
    density = master
    tolerance = 255 / 15 / 4

    def logical_bbox(im):
        box = im.getchannel("A").getbbox()
        return (
            (
                box[0] // master,
                box[1] // master,
                math.ceil(box[2] / master),
                math.ceil(box[3] / master),
            )
            if box
            else None
        )

    bounds = [(logical_bbox(im), x, y) for im, x, y in frames]
    valid = [(box, x, y) for box, x, y in bounds if box]
    if not valid:
        return key, None, None
    x = max(context.left, min(X + box[0] for box, X, Y in valid) - 1)
    y = max(context.top, min(Y + box[1] for box, X, Y in valid) - 1)
    X = min(context.right, max(X + box[2] for box, X, Y in valid) + 1)
    Y = min(context.bottom, max(Y + box[3] for box, X, Y in valid) + 1)
    w, h = X - x, Y - y
    n = len(frames)

    def appearance(im):
        a = im.getchannel("A")
        # Brightness and chroma have different optical sampling bandwidths.
        # Premultiply luminance and centered chroma by the original alpha.
        y, cb, cr = im.convert("RGB").convert("YCbCr").split()
        csize = (max(1, im.width // 2), max(1, im.height // 2))
        return (
            ImageChops.multiply(y, a),
            a,
            ImageChops.multiply(cb, a).resize(csize, Image.Resampling.BOX),
            ImageChops.multiply(cr, a).resize(csize, Image.Resampling.BOX),
        )

    def distance(a, b):
        return max(ImageStat.Stat(ImageChops.difference(x, y)).rms[0] for x, y in zip(a, b))

    def crop(frame):
        im, fx, fy = frame
        return im.crop(tuple(v * master for v in (x - fx, y - fy, X - fx, Y - fy)))

    # The registered master is the only source. Compare EVERY delivered
    # frame against it at the actual high-DPI display lattice, so spatial
    # reduction and codec error share one distortion envelope.
    display = (max(1, round(w * pixel_need)), max(1, round(h * pixel_need)))

    def displayed(im):
        return appearance(
            im if im.size == display else im.resize(display, Image.Resampling.LANCZOS)
        )

    originals = [crop(frame) for frame in frames]
    reference = [displayed(frame) for frame in originals]
    # Refine the sample grid on the longest physical pixel axis. Every
    # selected grid is measured against the registered master at display DPI.
    axis = max(w, h)

    def shape(samples):
        return (max(1, round(w * samples / axis)), max(1, round(h * samples / axis)))

    def fits(samples):
        target = shape(samples)
        return all(
            distance(ref, displayed(frame.resize(target, Image.Resampling.LANCZOS))) <= tolerance
            for frame, ref in zip(originals, reference)
        )

    low, high = axis, axis * master
    if low < high and fits(low):
        high = low
    else:
        while high - low > 1:
            mid = (low + high) // 2
            if fits(mid):
                high = mid
            else:
                low = mid
    density = high / axis
    pw, ph = shape(high)
    # Equivalent delivered cells share one slot. Original frame IDs and
    # temporal samples retain their full indexing and original clock.
    unique = []
    seen = {}
    slots = []
    previous_slot = None
    previous_display = None
    for frame, ref in zip(originals, reference):
        cell = frame if frame.size == (pw, ph) else frame.resize((pw, ph), Image.Resampling.LANCZOS)
        digest = hashlib.blake2b(cell.tobytes(), digest_size=32).digest()
        if digest in seen:
            slot = seen[digest]
        elif previous_display is not None and distance(ref, previous_display) <= tolerance:
            # Near-static adjacent source poses can reuse the preceding
            # decoded cell if they already meet the same display-domain
            # error bound. Never relax the spatial or codec tolerance.
            slot = previous_slot
        else:
            slot = len(unique)
            seen[digest] = slot
            unique.append(cell)
        slots.append(slot)
        if slot != previous_slot:
            previous_display = displayed(unique[slot])
            previous_slot = slot
    del originals

    def encode_layout(atlas, placements):
        cells = [placements[j] for j in slots]
        alpha = atlas.getchannel("A")

        def restored(decoded, cell):
            x, y, X, Y, ax, ay = cell
            patch = decoded.crop((ax, ay, ax + X - x, ay + Y - y))
            if (x, y, X, Y) == (0, 0, pw, ph):
                return patch
            frame = Image.new("RGBA", (pw, ph))
            frame.paste(patch, (x, y))
            return frame

        def acceptable(decoded):
            if ImageChops.difference(alpha, decoded.getchannel("A")).getbbox():
                return False
            return all(
                distance(ref, displayed(restored(decoded, q))) <= tolerance
                for q, ref in zip(cells, reference)
            )

        def lossless(image):
            buf = io.BytesIO()
            image.save(buf, "WEBP", lossless=True, method=4, exact=False)
            return buf.getvalue()

        def candidate(quality):
            buf = io.BytesIO()
            atlas.save(buf, "WEBP", quality=quality, alpha_quality=100, method=4, exact=False)
            packed = buf.getvalue()
            with Image.open(io.BytesIO(packed)) as original:
                decoded = original.convert("RGBA")
            return packed if acceptable(decoded) else None

        # Keep the exact lossless encoding as a measured rate baseline, not
        # just a fallback. More complex ornaments do not justify a larger
        # file when WebP's lossless predictor already wins.
        data = lossless(atlas)
        for quality in (65, 78, 88, 95):
            packed = candidate(quality)
            if packed is not None:
                if len(packed) < len(data):
                    data = packed
                if quality == 65:
                    lower = candidate(40) or candidate(55)
                    if lower is not None and len(lower) < len(data):
                        data = lower
                break
        # Train the palette on actual visible colors. Transparent packing
        # gutters contain no appearance information and must not consume
        # the palette budget. Use the same decoded-frame error criterion.
        rgb = atlas.convert("RGB")
        support = np.asarray(alpha) > 0
        visible = np.asarray(rgb)[support]
        if len(visible):
            training = Image.fromarray(visible.reshape(1, -1, 3), "RGB")
            trained = training.quantize(
                colors=256, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
            )
            palette = rgb.quantize(palette=trained, dither=Image.Dither.NONE).convert("RGBA")
            palette.putalpha(alpha)
            if acceptable(palette):
                packed = lossless(palette)
                if len(packed) < len(data):
                    data = packed
        return data

    # Compare actual encoded rate against the decoded footprint. Prefer
    # a compact layout only when the reduction in RGBA allocation pays
    # for any extra inline bytes. The objective is representation bytes,
    # not a fabricated estimate of browser latency.
    best = None
    for atlas, placements in pack_texture_cells(unique, pw, ph):
        data = encode_layout(atlas, placements)
        area = atlas.width * atlas.height
        wire = ((len(data) + 2) // 3) * 4
        cost = (wire + 4 * area, wire, area)
        if best is None or cost < best[0]:
            best = (cost, data, atlas.size, placements)
    del unique
    _, data, atlas_size, placements = best
    if role == "native" and density == master:
        original = (context.root / "assets/naiwa" / c["file"]).stat().st_size
        if (
            len(data) >= original
            and atlas_size[0] * atlas_size[1]
            >= c["columns"] * c["w"] * c["rows"] * c["h"] * master * master
        ):
            return key, None, None
    sx, sy = w / pw, h / ph
    # Frame geometry and atlas translation share one exact logical
    # lattice. The renderer needs only these six numbers per distinct cell.
    cell_geometry = [
        [
            x + cx * sx,
            y + cy * sy,
            (X - cx) * sx,
            (Y - cy) * sy,
            x + (cx - ax) * sx,
            y + (cy - ay) * sy,
        ]
        for cx, cy, X, Y, ax, ay in placements
    ]
    return (
        key,
        {
            "file": role + "-" + name + "-" + key + ".webp",
            "atlasWidth": atlas_size[0] * sx,
            "atlasHeight": atlas_size[1] * sy,
            "cells": cell_geometry,
            "rasterScale": density,
            "index": dict(zip(indices, slots)),
        },
        data,
    )
