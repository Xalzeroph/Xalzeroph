"""Decode and materialize contact-registered source frames."""

from PIL import Image
from .materials import composite_accessories


def read_native_frame(context, c, i, density):
    if c["file"] not in context.sources:
        context.sources[c["file"]] = Image.open(context.root / "assets/naiwa" / c["file"]).convert(
            "RGBA"
        )
    d = c["rasterScale"]
    w, h = c["w"] * d, c["h"] * d
    x = i % c["columns"] * w
    y = i // c["columns"] * h
    im = context.sources[c["file"]].crop((x, y, x + w, y + h))
    return (
        im
        if density == d
        else im.resize((c["w"] * density, c["h"] * density), Image.Resampling.LANCZOS)
    )


def render_pose_canvas(context, c, i, density=1):
    x = max(context.left, c["x"] - context.pad)
    y = max(context.top, c["y"] - context.pad)
    X = min(context.right, c["x"] + c["w"] + context.pad)
    Y = min(context.bottom, c["y"] + c["h"] + context.pad)
    frame = Image.new("RGBA", ((X - x) * density, (Y - y) * density))
    frame.paste(
        read_native_frame(context, c, i, density), ((c["x"] - x) * density, (c["y"] - y) * density)
    )
    return frame, x, y


def materialize_registered_frame(context, role, name, i, pose=None, palette=None, prepared=None):
    c = context.clips[name]
    key = (role, tuple(palette or ()), c["file"], i)
    if key in context.dressed:
        return context.dressed[key]
    density = c["rasterScale"]
    if role == "native":
        value = (read_native_frame(context, c, i, density), c["x"], c["y"])
    else:
        frame, x, y = prepared
        value = (composite_accessories(context, frame, role, pose, palette, density), x, y)
    context.dressed[key] = value
    return value
