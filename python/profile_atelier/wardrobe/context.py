"""Source atlas ownership and immutable appearance configuration."""

from dataclasses import dataclass, field
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

from .types import AppearanceCatalog, FrameKey, RegisteredFrame, SourceClip, SourceManifest


@dataclass(slots=True)
class WardrobeContext:
    root: Path
    clips: dict[str, SourceClip]
    style: AppearanceCatalog
    left: int
    top: int
    right: int
    bottom: int
    pad: int
    sources: dict[str, Image.Image] = field(default_factory=dict)
    dressed: dict[FrameKey, RegisteredFrame] = field(default_factory=dict)

    @classmethod
    def load(cls, root: Path) -> "WardrobeContext":
        manifest: SourceManifest = json.loads((root / "assets/naiwa/manifest.json").read_text(encoding="utf-8"))
        clips = manifest["clips"]
        style: AppearanceCatalog = json.loads((root / "assets/naiwa/appearance.json").read_text(encoding="utf-8"))
        for role in style["roles"].values():
            role["accessories"].sort(key=lambda accessory: accessory["depth"] != "rear")
            for accessory in role["accessories"]:
                paths = accessory["paths"]
                vertices = np.asarray(
                    [point for part in paths for point in part["points"]], dtype=np.float32
                )
                accessory["vertices"] = vertices
                accessory["ends"] = np.cumsum([0] + [len(part["points"]) for part in paths])
                accessory["stroke"] = max((part.get("width", 0.0) for part in paths), default=0.0)
                accessory["bend"] = np.maximum(0.0, -vertices[:, 1]) ** 2
        return cls(
            root,
            clips,
            style,
            min(c["x"] for c in clips.values()),
            min(c["y"] for c in clips.values()),
            max(c["x"] + c["w"] for c in clips.values()),
            max(c["y"] + c["h"] for c in clips.values()),
            math.ceil(manifest["unit"] / 10),
        )
