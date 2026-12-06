"""Regular grids and height-ordered shelf packing for texture atlases."""

import math
from collections.abc import Iterator, Sequence
from PIL import Image

from .types import Placement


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
        cursor = 0
        top = 0
        shelf = 0
        right = 0
        placements = [None] * n
        for i in ordered:
            w, h = sizes[i]
            if cursor + w > limit:
                top += shelf
                cursor = 0
                shelf = 0
            x, y, X, Y = crops[i]
            placements[i] = (x, y, X, Y, cursor + 2, top + 2)
            cursor += w
            shelf = max(shelf, h)
            right = max(right, cursor)
        height = top + shelf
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
