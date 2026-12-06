"""Lossless registered master frames, addressed by their render recipe."""

from pathlib import Path

from PIL import Image, PngImagePlugin

from .types import RegisteredFrame


def restore_frame(directory: Path, index: int) -> RegisteredFrame | None:
    file = directory / f"{index}.png"
    if not file.exists():
        return None
    with Image.open(file) as image:
        x, y = map(int, image.info["origin"].split())
        image.load()
        return (image if image.mode == "RGBA" else image.convert("RGBA")), x, y


def store_frame(directory: Path, index: int, frame: RegisteredFrame) -> None:
    directory.mkdir(parents=True, exist_ok=True)
    image, x, y = frame
    metadata = PngImagePlugin.PngInfo()
    metadata.add_text("origin", f"{x} {y}")
    file = directory / f"{index}.png"
    temporary = file.with_suffix(".tmp")
    image.save(temporary, format="PNG", compress_level=1, pnginfo=metadata)
    temporary.replace(file)
