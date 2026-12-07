"""Regular grids and height-ordered shelf packing for texture atlases."""

import math
from collections.abc import Iterator, Sequence
from PIL import Image

from .types import Placement


def shelf_layout(sizes, crops, ordered, limit, reuse):
    """Height-ordered shelf packing with logarithmic first-fit queries."""
    n = len(sizes)
    placements = [None] * n
    shelves = []
    top = right = 0
    # Leaf i stores the free width on shelf i; internal nodes store maxima.
    # Search the earliest fitting shelf without a linear scan.
    leaves = 1 << (n - 1).bit_length()
    free = [0] * (2 * leaves)
    for i in ordered:
        w, h = sizes[i]
        if reuse and free[1] >= w:
            node = 1
            while node < leaves:
                node *= 2
                if free[node] < w:
                    node += 1
            j = node - leaves
        elif not reuse and shelves and shelves[-1][1] + w <= limit:
            j = len(shelves) - 1
        else:
            j = len(shelves)
            shelves.append([top, 0])
            top += h
        y0, x0 = shelves[j]
        x, y, X, Y = crops[i]
        placements[i] = (x, y, X, Y, x0 + 2, y0 + 2)
        cursor = x0 + w
        shelves[j][1] = cursor
        right = max(right, cursor)
        if reuse:
            node = leaves + j
            free[node] = limit - cursor
            while node > 1:
                node //= 2
                free[node] = max(free[node * 2], free[node * 2 + 1])
    return right, top, placements


def pack_texture_cells(
    unique: Sequence[Image.Image], pw: int, ph: int
) -> Iterator[tuple[int, int, list[Placement]]]:
    # Pack visible rectangles, not their full common pose envelope. Each
    # cell keeps its own crop offset and a two-texel isolation gutter.
    n = len(unique)
    lo = max(1, math.ceil(n / max(1, 16383 // ph)))
    hi = min(n, 16383 // pw)
    lengths = lambda c: max(c * pw, math.ceil(n / c) * ph)
    compact = min(range(lo, hi + 1), key=lengths)
    extent = lengths(compact) + max(pw, ph)
    columns = min(
        (c for c in range(lo, hi + 1) if lengths(c) <= extent),
        key=lambda c: (c * math.ceil(n / c), lengths(c)),
    )
    rows = math.ceil(n / columns)
    regular = (
        columns * pw,
        rows * ph,
        [(0, 0, pw, ph, (i % columns) * pw, (i // columns) * ph) for i in range(n)],
    )
    best = regular
    # Align crop edges and atlas origins to the chroma sampling lattice.
    # A transparent guard also isolates neighboring textures under SVG
    # interpolation. Uniform packing remains a valid candidate.
    crops = []
    for cell in unique:
        box = cell.getchannel("A").getbbox() or (0, 0, 1, 1)
        x = max(0, (box[0] - 2) // 2 * 2)
        y = max(0, (box[1] - 2) // 2 * 2)
        X = min(pw, math.ceil((box[2] + 2) / 2) * 2)
        Y = min(ph, math.ceil((box[3] + 2) / 2) * 2)
        crops.append((x, y, X, Y))
    sizes = [
        (math.ceil((X - x + 4) / 2) * 2, math.ceil((Y - y + 4) / 2) * 2) for x, y, X, Y in crops
    ]
    total = sum(w * h for w, h in sizes)
    longest = max(w for w, h in sizes)
    ordered = sorted(range(n), key=lambda i: (-sizes[i][1], -sizes[i][0], i))
    widths = {
        max(longest, min(16382, math.ceil(w / 2) * 2))
        for w in (math.sqrt(total), math.sqrt(total) + longest, best[0], longest)
    }
    for limit in sorted(widths):
        for reuse in (False, True):
            right, height, placements = shelf_layout(sizes, crops, ordered, limit, reuse)
            if height > 16383 or right > 16383 or max(right, height) > max(best[0], best[1]):
                continue
            if (right * height, max(right, height)) < (best[0] * best[1], max(best[0], best[1])):
                best = (right, height, placements)

    yield best
    if best is not regular:
        yield regular


def assemble_texture_cells(
    unique: Sequence[Image.Image], layout: tuple[int, int, list[Placement]]
) -> Image.Image:
    aw, ah, placements = layout
    atlas = Image.new("RGBA", (aw, ah))
    for cell, (x, y, X, Y, ax, ay) in zip(unique, placements):
        atlas.paste(cell.crop((x, y, X, Y)), (ax, ay))
    return atlas
