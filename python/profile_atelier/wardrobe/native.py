"""Decode native animation cells without wardrobe dependencies."""

from __future__ import annotations

from typing import TYPE_CHECKING
from PIL import Image

from .types import SourceClip

if TYPE_CHECKING:
    from .context import WardrobeContext


def read_native_frame(
    context: WardrobeContext, clip: SourceClip, index: int, density: int
) -> Image.Image:
    source = clip["file"]
    if source not in context.sources:
        with Image.open(context.root / "assets/naiwa" / source) as image:
            context.sources[source] = image.convert("RGBA")
    master_density = clip["rasterScale"]
    width, height = clip["w"] * master_density, clip["h"] * master_density
    x = index % clip["columns"] * width
    y = index // clip["columns"] * height
    frame = context.sources[source].crop((x, y, x + width, y + height))
    return (
        frame
        if density == master_density
        else frame.resize(
            (clip["w"] * density, clip["h"] * density), Image.Resampling.LANCZOS
        )
    )


def canonical_source_clips(clips):
    """Select the complete native timeline for each physical source."""
    canonical = {}
    for name, clip in clips.items():
        source = clip["file"]
        if source not in canonical or len(clip["sequence"]) > len(clips[canonical[source]]["sequence"]):
            canonical[source] = name
    return canonical
