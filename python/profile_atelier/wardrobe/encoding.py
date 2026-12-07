"""Encode sparse texture requests under a display-domain error bound."""

import hashlib
import io
import math
import struct
from itertools import product
import cv2
import numpy as np
from PIL import Image, ImageChops
from .numerics import alpha_partition_row
from .packing import assemble_texture_cells, pack_texture_cells
from .types import EncodedTexture, RegisteredFrame, SourceClip, TextureRequest


def alpha_chunk(data):
    """Return the complete RIFF alpha chunk, including its alignment byte."""
    offset = 12
    while offset + 8 <= len(data):
        size = struct.unpack_from("<I", data, offset + 4)[0]
        end = offset + 8 + size + (size & 1)
        if data[offset:offset + 4] == b"ALPH":
            return offset, end
        offset = end
    return None


def alpha_partitions(alpha):
    """Optimal weighted scalar quantization on the occupied alpha alphabet.

    The interval costs are computed from prefix moments. The dynamic
    program uses monotone interval minima, so each row needs O(n log n)
    comparisons rather than O(n²). Endpoints retain their original support.
    """
    histogram = np.asarray(alpha.histogram()[1:255], dtype=np.int64)
    values = np.flatnonzero(histogram) + 1
    n = len(values)
    if n < 2:
        return
    weights = histogram[values - 1]
    count = np.concatenate(([0], np.cumsum(weights)))
    total = np.concatenate(([0], np.cumsum(weights * values)))
    square = np.concatenate(([0], np.cumsum(weights * values * values)))
    mass = count[None, 1:] - count[:-1, None]
    first = total[None, 1:] - total[:-1, None]
    second = square[None, 1:] - square[:-1, None]
    center = np.floor_divide(first + mass // 2, np.maximum(1, mass))
    cost = np.ascontiguousarray(second - 2 * center * first + center * center * mass, dtype=np.int64)
    # Positive weights and convex squared error give a Monge interval cost.
    previous = np.full(n + 1, np.inf)
    previous[0] = 0
    parents = []
    targets = {1 << i for i in range((n - 1).bit_length())}
    for levels in range(1, max(targets) + 1):
        # Native monotone divide-and-conquer avoids ragged index tensors.
        current, parent = alpha_partition_row(levels, previous, cost)
        parents.append(parent)
        previous = current
        if levels not in targets:
            continue
        lut = list(range(256))
        j = n
        for row in reversed(parents):
            i = int(row[j])
            v = int(center[i, j - 1])
            for value in values[i:j]:
                lut[int(value)] = v
            j = i
        yield lut


def raster_identity(image):
    return hashlib.blake2b(image.tobytes(), digest_size=32).digest()


def image_bytes(image):
    return image.width * image.height * len(image.getbands())


def band_bytes(bands):
    return sum(band.nbytes for band in bands)


def decoded_webp(data, cache):
    def decode():
        with Image.open(io.BytesIO(data)) as image:
            return image.convert("RGBA")

    identity = hashlib.blake2b(data, digest_size=32).digest()
    return cache.get(("decode", identity), decode, image_bytes), ("webp", identity)


def cached_webp(image, cache, identity=None, **options):
    """Share identical physical encoder inputs, independently of display DPI."""
    key = (
        "webp", image.mode, image.size,
        raster_identity(image) if identity is None else identity,
        tuple(sorted(options.items())),
    )

    def encode():
        buffer = io.BytesIO()
        # Pillow's save mutates encoderinfo on the image object. Each
        # native encoding owns its image even when physical pixels are shared.
        image.copy().save(buffer, "WEBP", **options)
        return buffer.getvalue()

    return cache.get(key, encode, len)


def compact_alpha(data, alpha, acceptable, cache):
    """Search uniform and distribution-adaptive alpha lattices."""
    span = alpha_chunk(data)
    if span is None:
        return data
    start, end = span
    colorless = Image.new("RGBA", alpha.size)
    best = data
    occupied = [i for i, count in enumerate(alpha.histogram()) if count]
    tested = {}

    def probe(lut):
        nonlocal best
        mapping = tuple(lut[i] for i in occupied)
        if mapping in tested:
            return tested[mapping]
        quantized = alpha.point(lut)
        colorless.putalpha(quantized)
        encoded = cached_webp(
            colorless, cache, identity=("alpha", raster_identity(quantized)),
            quality=1, alpha_quality=100, method=4, exact=False,
        )
        chunk = alpha_chunk(encoded)
        if chunk is None:
            tested[mapping] = False
            return False
        a, b = chunk
        body = data[8:start] + encoded[a:b] + data[end:]
        candidate = b"RIFF" + struct.pack("<I", len(body)) + body
        decoded, identity = decoded_webp(candidate, cache)
        feasible = acceptable(decoded, identity, quantized)
        tested[mapping] = feasible
        if feasible and len(candidate) < len(best):
            best = candidate
        return feasible

    step = 2
    while step < 256:
        lut = [0] + [
            max(1, min(254, ((value + step // 2) // step) * step))
            for value in range(1, 255)
        ] + [255]
        if not probe(lut):
            break
        step *= 2
    # A coarser adaptive lattice can preserve frequent edge values with
    # less distortion. Start coarse and stop at the first feasible rate.
    for lut in alpha_partitions(alpha):
        if probe(lut):
            break
    return best


def translated_cells(cells, frame_slots, pw, ph):
    """Share identical visible patches without changing their frame origins."""
    patches = []
    mappings = []
    known = {}
    for cell in cells:
        box = cell.getchannel("A").getbbox() or (0, 0, 1, 1)
        patch = cell.crop(box)
        fingerprint = (patch.size, hashlib.blake2b(patch.tobytes(), digest_size=32).digest())
        slot = known.get(fingerprint)
        if slot is None:
            slot = len(patches)
            known[fingerprint] = slot
            patches.append(patch)
        gx, gy = min(2, pw - patch.width), min(2, ph - patch.height)
        mappings.append((slot, box[0] - gx, box[1] - gy))
    if len(patches) == len(cells):
        return None
    canonical = []
    for patch in patches:
        frame = Image.new("RGBA", (pw, ph))
        frame.paste(patch, (min(2, pw - patch.width), min(2, ph - patch.height)))
        canonical.append(frame)
    return canonical, [mappings[slot] for slot in frame_slots]


def reuse_temporal_cells(cells, appearances, references, slots, within, radius):
    """Bounded nonlocal reuse of directly measured perceptual equivalents.

    Band means are lower bounds on their RMS distances. A matching
    representative must occupy the query bin or a neighboring bin.
    The latest representative per bin is a bounded reuse hint, not an
    exhaustive nearest-neighbor index; missed matches retain their cells.
    """
    if len(cells) < 2:
        return cells, slots
    groups = [[] for _ in cells]
    for slot, refs in zip(slots, references):
        groups[slot].extend(refs)

    def signature(bands):
        return tuple(math.floor(float(band.mean()) / radius) for band in bands)

    offsets = tuple(product((-1, 0, 1), repeat=len(appearances[0])))
    buckets = {}
    retained = []
    retained_appearances = []
    remap = []
    for cell, appearance, refs in zip(cells, appearances, groups):
        key = signature(refs[0])
        match = None
        for offset in offsets:
            candidate = buckets.get(tuple(a + b for a, b in zip(key, offset)))
            if candidate is None:
                continue
            representative = retained_appearances[candidate]
            if all(within(ref, representative, radius) for ref in refs):
                match = candidate
                break
        if match is None:
            match = len(retained)
            retained.append(cell)
            retained_appearances.append(appearance)
            buckets[signature(appearance)] = match
        remap.append(match)
    return retained, [remap[slot] for slot in slots]


def encode_texture_request(
    item: tuple[str, TextureRequest],
    frames: list[RegisteredFrame],
    c: SourceClip,
    original_size: int,
    probe_cache,
    pool,
) -> EncodedTexture:
    key, request = item
    role, name, indices = request["role"], request["name"], request["indices"]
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
    x = min(fx + box[0] for box, fx, fy in valid) - 1
    y = min(fy + box[1] for box, fx, fy in valid) - 1
    X = max(fx + box[2] for box, fx, fy in valid) + 1
    Y = max(fy + box[3] for box, fx, fy in valid) + 1
    w, h = X - x, Y - y

    def appearance(im):
        a = im.getchannel("A")
        # Brightness and chroma have different optical sampling bandwidths.
        # Premultiply luminance and centered chroma by the original alpha.
        y, cb, cr = im.convert("RGB").convert("YCbCr").split()
        csize = (max(1, im.width // 2), max(1, im.height // 2))
        return tuple(np.asarray(band) for band in (
            ImageChops.multiply(y, a),
            a,
            ImageChops.multiply(cb, a).resize(csize, Image.Resampling.BOX),
            ImageChops.multiply(cr, a).resize(csize, Image.Resampling.BOX),
        ))

    def within(a, b, radius):
        return all(
            cv2.norm(x, y, cv2.NORM_L2) / math.sqrt(x.size) <= radius
            for x, y in zip(a, b)
        )

    pigment = tuple(request["palette"] or ())

    def crop(index, frame):
        im, fx, fy = frame
        box = tuple(v * master for v in (x - fx, y - fy, X - fx, Y - fy))

        def compute():
            cell = im.crop(box)
            return cell, raster_identity(cell)

        # Registered frame ownership is source-local and immutable.
        # Repeated requests share both the crop and its content digest.
        return probe_cache.get(
            ("crop", role, pigment, index, box), compute,
            lambda value: image_bytes(value[0]) + len(value[1]),
        )

    # The registered master is the only source. Compare EVERY delivered
    # frame against it at the actual high-DPI display lattice, so spatial
    # reduction and codec error share one distortion envelope.
    display = (max(1, round(w * pixel_need)), max(1, round(h * pixel_need)))

    def displayed(im):
        return appearance(
            im if im.size == display else im.resize(display, Image.Resampling.LANCZOS)
        )

    # Identical registered masters share every subsequent distortion probe,
    # not merely the final atlas slot. Keep the original clock/index mapping.
    originals = []
    master_slots = []
    master_seen = {}
    fingerprints = []
    for index, frame in zip(indices, frames):
        cell, fingerprint = crop(index, frame)
        if fingerprint not in master_seen:
            master_seen[fingerprint] = len(originals)
            originals.append(cell)
            fingerprints.append(fingerprint)
        master_slots.append(master_seen[fingerprint])

    def probe(frame, fingerprint, target):
        # Physical reconstruction does not depend on the display lattice.
        # Keep one immutable resample for every requested presentation DPI.
        physical = (fingerprint, frame.size, target)
        cell = frame if frame.size == target else probe_cache.get(
            ("resize", *physical),
            lambda: frame.resize(target, Image.Resampling.LANCZOS),
            image_bytes,
        )
        bands = probe_cache.get(
            ("display", *physical, display), lambda: displayed(cell), band_bytes,
        )
        return cell, bands

    reference = [
        probe(frame, fingerprint, frame.size)[1]
        for frame, fingerprint in zip(originals, fingerprints)
    ]
    # Refine the sample grid on the longest physical pixel axis. Every
    # selected grid is measured against the registered master at display DPI.
    axis = max(w, h)

    def shape(samples):
        return (max(1, round(w * samples / axis)), max(1, round(h * samples / axis)))

    # A failed probe identifies a hard frame. Test that witness first
    # at the next spatial resolution, without changing the selected grid.
    probe_order = list(range(len(originals)))

    def evaluate(samples):
        target = shape(samples)
        cells = [None] * len(originals)
        for position, index in enumerate(probe_order):
            cell, appearance_probe = probe(originals[index], fingerprints[index], target)
            if not within(reference[index], appearance_probe, tolerance):
                probe_order[0], probe_order[position] = index, probe_order[0]
                return None
            cells[index] = cell
        return cells

    low, high = axis, axis * master
    selected = originals
    if low < high:
        cells = evaluate(low)
        if cells is not None:
            high, selected = low, cells
        else:
            while high - low > 1:
                mid = (low + high) // 2
                cells = evaluate(mid)
                if cells is None:
                    low = mid
                else:
                    high, selected = mid, cells
    density = high / axis
    pw, ph = shape(high)
    # Equivalent delivered cells share one slot. Original frame IDs and
    # temporal samples retain their full indexing and original clock.
    unique = []
    seen = {}
    unique_slots = []
    for cell in selected:
        digest = hashlib.blake2b(cell.tobytes(), digest_size=32).digest()
        if digest in seen:
            slot = seen[digest]
        else:
            slot = len(unique)
            seen[digest] = slot
            unique.append(cell)
        unique_slots.append(slot)
    del originals, selected

    # A source clock can contain visually equivalent neighboring samples.
    # Retain its complete logical frame index while sharing the physical
    # atlas cell. Bound the additional temporal approximation by half the
    # existing display-domain error envelope (triangle inequality).
    references_by_slot = [[] for _ in unique]
    for slot, ref in zip(unique_slots, reference):
        references_by_slot[slot].append(ref)
    base_representations = [(unique, unique_slots)]
    seen_assignments = {tuple(unique_slots)}
    # Explore the two endpoints of the existing temporal distortion allocation.
    # The complete envelope may collapse more visually equivalent poses; codec
    # candidates still compare every displayed frame to its registered master.
    for radius in (tolerance / 2, tolerance):
        compact, appearances, compact_slots = [], [], []
        representative = None
        for cell, refs in zip(unique, references_by_slot):
            if representative is None or any(
                not within(ref, representative, radius) for ref in refs
            ):
                compact.append(cell)
                representative = displayed(cell)
                appearances.append(representative)
            compact_slots.append(len(compact) - 1)
        compact, compact_slots = reuse_temporal_cells(
            compact, appearances, references_by_slot, compact_slots, within, radius,
        )
        assignment = [compact_slots[i] for i in unique_slots]
        identity = tuple(assignment)
        if len(compact) < len(unique) and identity not in seen_assignments:
            seen_assignments.add(identity)
            base_representations.insert(0, (compact, assignment))
    # Exact translation reuse is independent of the temporal approximation.
    # Evaluate smaller physical atlases first, retaining the unshifted
    # representation as a rate baseline. Logical frames retain their offsets.
    representations = []
    for cells, frame_slots in base_representations:
        translated = translated_cells(cells, frame_slots, pw, ph)
        if translated is not None:
            representations.append(translated)
        representations.append((cells, [(slot, 0, 0) for slot in frame_slots]))

    def encode_layout(atlas, placements, frame_slots):
        comparisons = {}
        for (slot, dx, dy), ref in zip(frame_slots, reference):
            comparisons.setdefault((*placements[slot], dx, dy), []).append(ref)
        alpha = atlas.getchannel("A")
        atlas_identity = raster_identity(atlas)

        def restored(decoded, cell):
            x, y, X, Y, ax, ay, dx, dy = cell
            patch = decoded.crop((ax, ay, ax + X - x, ay + Y - y))
            if (x + dx, y + dy, X + dx, Y + dy) == (0, 0, pw, ph):
                return patch
            frame = Image.new("RGBA", (pw, ph))
            frame.paste(patch, (x + dx, y + dy))
            return frame

        def acceptance():
            comparison_order = list(comparisons.items())

            def acceptable(decoded, identity, expected_alpha=alpha):
                if ImageChops.difference(expected_alpha, decoded.getchannel("A")).getbbox():
                    return False
                for i, (q, references) in enumerate(comparison_order):
                    physical = (identity, q, pw, ph)
                    frame = probe_cache.get(
                        ("restore", *physical), lambda: restored(decoded, q), image_bytes,
                    )
                    cell = probe_cache.get(
                        ("restored-display", *physical, display),
                        lambda: displayed(frame), band_bytes,
                    )
                    if any(not within(ref, cell, tolerance) for ref in references):
                        comparison_order[0], comparison_order[i] = (
                            comparison_order[i], comparison_order[0]
                        )
                        return False
                return True

            return acceptable

        def lossless(image, identity=None):
            return cached_webp(
                image, probe_cache, identity=identity, lossless=True, method=4, exact=False,
            )

        def candidate(quality, acceptable):
            packed = cached_webp(
                atlas, probe_cache, identity=atlas_identity,
                quality=quality, alpha_quality=100, method=4, exact=False,
            )
            return packed if acceptable(*decoded_webp(packed, probe_cache)) else None

        def search_quality():
            # Lossless is the rate baseline. Keep the existing probes, then
            # refine the measured feasible interval towards lower codec quality.
            # Compare encoded lengths only after measuring candidate feasibility.
            data = None
            acceptable = acceptance()
            tested = {}

            def probe_quality(quality):
                nonlocal data
                if quality not in tested:
                    packed = candidate(quality, acceptable)
                    tested[quality] = packed is not None
                    if packed is not None and (data is None or len(packed) < len(data)):
                        data = packed
                return tested[quality]

            feasible = None
            rejected = -1
            for quality in (65, 78, 88, 95):
                if probe_quality(quality):
                    feasible = quality
                    break
                rejected = quality
            if feasible == 65:
                if probe_quality(40):
                    feasible = 40
                    rejected = -1
                elif probe_quality(55):
                    feasible, rejected = 55, 40
                else:
                    rejected = 55
            if feasible is not None:
                # The encoder's quality parameter is an integer in [0, 100].
                # Search on measured acceptance, not an assumed distortion
                # guarantee. Every retained encoding has passed acceptable().
                while feasible - rejected > 1:
                    quality = (feasible + rejected) // 2
                    if probe_quality(quality):
                        feasible = quality
                    else:
                        rejected = quality
            return data

        def search_palette():
            data = None
            acceptable = acceptance()
            # Train the palette on actual visible colors. Transparent packing
            # gutters contain no appearance information and must not consume
            # the palette budget. Use the same decoded-frame error criterion.
            rgb = atlas.convert("RGB")
            support = np.asarray(alpha) > 0
            visible = np.asarray(rgb)[support]
            if len(visible):
                training = Image.fromarray(visible.reshape(1, -1, 3), "RGB")
                # Explore the indexed-color hierarchy below the actual source
                # cardinality. Every retained candidate satisfies the same
                # per-frame display error bound and preserves the full alpha plane.
                source_colors = training.getcolors(256)
                colors = 256 if source_colors is None else (
                    1 << (max(1, len(source_colors) - 1).bit_length() - 1)
                )
                while colors >= 2:
                    trained = training.quantize(
                        colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE
                    )
                    palette = rgb.quantize(palette=trained, dither=Image.Dither.NONE).convert("RGBA")
                    palette.putalpha(alpha)
                    if not acceptable(palette, ("pixels", raster_identity(palette))):
                        break
                    packed = lossless(palette)
                    if data is None or len(packed) < len(data):
                        data = packed
                    colors //= 2
            return data

        # These searches are independent. Preserve original tie precedence
        # and each adaptive branch's stopping rule; never speculate on a
        # dependent quality probe just to fill a worker slot.
        candidates = pool.map(lambda search: search(), (
            lambda: lossless(atlas, atlas_identity), search_quality, search_palette,
        ))
        data = min((value for value in candidates if value is not None), key=len)
        return compact_alpha(data, alpha, acceptance(), probe_cache)

    # Compare actual encoded rate against the decoded footprint. Prefer
    # a compact layout only when the reduction in RGBA allocation pays
    # for any extra inline bytes. The objective is representation bytes,
    # not a fabricated estimate of browser latency.
    best = None
    for cells, frame_slots in representations:
        for layout in pack_texture_cells(cells, pw, ph):
            aw, ah, placements = layout
            area = aw * ah
            # Decoded memory alone is a lower bound on total delivery cost.
            # A dominated layout cannot win even with zero compressed bytes.
            if best is not None and 4 * area >= best[0][0]:
                continue
            atlas = assemble_texture_cells(cells, layout)
            data = encode_layout(atlas, placements, frame_slots)
            wire = ((len(data) + 2) // 3) * 4
            cost = (wire + 4 * area, wire, area)
            if best is None or cost < best[0]:
                best = (cost, data, atlas.size, placements, frame_slots)
            del atlas
    _, data, atlas_size, placements, frame_slots = best
    geometry = list(dict.fromkeys(frame_slots))
    geometry_slots = {cell: i for i, cell in enumerate(geometry)}
    slots = [geometry_slots[frame_slots[i]] for i in master_slots]
    if role == "native" and density == master:
        if (
            len(data) >= original_size
            and atlas_size[0] * atlas_size[1]
            >= c["columns"] * c["w"] * c["rows"] * c["h"] * master * master
        ):
            return key, None, None
    sx, sy = w / pw, h / ph
    # Frame geometry and atlas translation share one exact logical
    # lattice. The renderer needs only these six numbers per distinct cell.
    cell_geometry = []
    for slot, dx, dy in geometry:
        cx, cy, X, Y, ax, ay = placements[slot]
        cell_geometry.append([
            x + (cx + dx) * sx,
            y + (cy + dy) * sy,
            (X - cx) * sx,
            (Y - cy) * sy,
            x + (cx + dx - ax) * sx,
            y + (cy + dy - ay) * sy,
        ])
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
