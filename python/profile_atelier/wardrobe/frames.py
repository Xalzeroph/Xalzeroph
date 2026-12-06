"""Native atlas decoding and registered-frame ownership."""

from PIL import Image

from .context import WardrobeContext
from .materials import composite_accessories
from .types import AttachmentPose, FrameKey, Palette, RegisteredFrame, SourceClip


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


def render_pose_canvas(
    context: WardrobeContext, clip: SourceClip, index: int, density: int = 1
) -> RegisteredFrame:
    left = max(context.left, clip["x"] - context.pad)
    top = max(context.top, clip["y"] - context.pad)
    right = min(context.right, clip["x"] + clip["w"] + context.pad)
    bottom = min(context.bottom, clip["y"] + clip["h"] + context.pad)
    frame = Image.new("RGBA", ((right - left) * density, (bottom - top) * density))
    frame.paste(
        read_native_frame(context, clip, index, density),
        ((clip["x"] - left) * density, (clip["y"] - top) * density),
    )
    return frame, left, top


def frame_key(
    context: WardrobeContext, role: str, name: str, index: int, palette: Palette | None
) -> FrameKey:
    return role, tuple(palette or ()), context.clips[name]["file"], index


def register_native_frame(
    context: WardrobeContext, name: str, index: int, palette: Palette | None
) -> None:
    key = frame_key(context, "native", name, index, palette)
    if key not in context.dressed:
        clip = context.clips[name]
        context.dressed[key] = (
            read_native_frame(context, clip, index, clip["rasterScale"]),
            clip["x"],
            clip["y"],
        )


def register_attached_frame(
    context: WardrobeContext,
    role: str,
    name: str,
    index: int,
    pose: AttachmentPose,
    palette: Palette | None,
    prepared: RegisteredFrame,
) -> None:
    key = frame_key(context, role, name, index, palette)
    if key not in context.dressed:
        frame, x, y = prepared
        density = context.clips[name]["rasterScale"]
        context.dressed[key] = (
            composite_accessories(context, frame, role, pose, palette, density),
            x,
            y,
        )


def read_registered_frame(
    context: WardrobeContext, role: str, name: str, index: int, palette: Palette | None
) -> RegisteredFrame:
    return context.dressed[frame_key(context, role, name, index, palette)]
