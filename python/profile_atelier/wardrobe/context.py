"""Source atlas ownership and immutable appearance configuration."""

from base64 import b64decode
from dataclasses import dataclass, field
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

from .geometry import measure_silhouette, observe_mount, project_body_coordinates
from .optics import sample_field
from .types import (
    AppearanceCatalog, BoundaryRig, FrameKey, Mount, RegisteredFrame, SourceClip,
    SourceFrame, SourceManifest,
)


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
    unit: int
    reference_radii: dict[Mount, float]
    shared_boundaries: dict[SourceFrame, SourceFrame]
    boundary_rigs: dict[SourceFrame, BoundaryRig] = field(default_factory=dict)
    sources: dict[str, Image.Image] = field(default_factory=dict)
    dressed: dict[FrameKey, RegisteredFrame] = field(default_factory=dict)

    @classmethod
    def load(cls, root: Path) -> "WardrobeContext":
        manifest: SourceManifest = json.loads((root / "assets/naiwa/manifest.json").read_text(encoding="utf-8"))
        clips = manifest["clips"]
        style: AppearanceCatalog = json.loads((root / "assets/naiwa/appearance.json").read_text(encoding="utf-8"))
        for role in style["roles"].values():
            for accessory in role["accessories"]:
                paths = accessory["paths"]
                vertices = np.asarray(
                    [point for part in paths for point in part["points"]], dtype=np.float32
                )
                accessory["vertices"] = vertices
                accessory["ends"] = np.cumsum([0] + [len(part["points"]) for part in paths])
                accessory["stroke"] = max((part.get("width", 0.0) for part in paths), default=0.0)
                accessory["bound_paths"] = tuple(
                    k for k, part in enumerate(paths) if "bind" in part
                )
                distance = np.linalg.norm(vertices, axis=1)
                reach = max(float(distance.max()), 1e-6)
                if accessory["joint"] == "flex":
                    # The neutral axis is fitted to the actual authored shape,
                    # with its origin at the attachment root.
                    _, axes = np.linalg.eigh(vertices.T @ vertices)
                    longitudinal = axes[:, -1]
                    if longitudinal @ vertices[int(distance.argmax())] < 0:
                        longitudinal = -longitudinal
                    axis = np.column_stack((
                        longitudinal, [-longitudinal[1], longitudinal[0]]
                    ))
                    coordinates = vertices @ axis
                    accessory["flex_frame"] = (
                        coordinates, axis, max(float(np.abs(coordinates[:, 0]).max()), 1e-6)
                    )
                    accessory["rigid_parts"] = tuple(
                        (accessory["ends"][k], accessory["ends"][k + 1],
                         np.asarray(part["rigidAt"], dtype=np.float32) @ axis)
                        for k, part in enumerate(paths) if "rigidAt" in part
                    )
                accessory["binding"] = (
                    tuple(accessory["anchor"]), accessory["material"],
                    accessory["joint"], reach * accessory["scale"],
                )

        # One anatomical ruler for every native action and every appearance.
        reference = clips["idle_belly"]
        density = reference["rasterScale"]
        width, height = reference["w"] * density, reference["h"] * density
        index = reference["sequence"][0]
        left = index % reference["columns"] * width
        top = index // reference["columns"] * height
        with Image.open(root / "assets/naiwa" / reference["file"]) as source:
            image = source.convert("RGBA").crop((left, top, left + width, top + height))
        image = image.resize((reference["w"], reference["h"]), Image.Resampling.LANCZOS)
        yy, xx = np.indices((image.height, image.width), dtype=np.float32)
        geometry = measure_silhouette(image, xx, yy)
        head = geometry["candidates"][int(geometry["scores"].argmax())]
        head_radius = max(
            1.0, min(geometry["r"] * 0.57, float(sample_field(geometry["dist"], head)))
        )
        chart = project_body_coordinates(geometry, head, head_radius)
        radii = {}
        reach = 0.0
        for role in style["roles"].values():
            for accessory in role["accessories"]:
                mount = tuple(accessory["anchor"])
                mounts = {mount}
                for part in accessory["paths"]:
                    mounts.update(tuple(point) for point in part.get("bind", ()) if point is not None)
                for point in mounts:
                    if point not in radii:
                        radii[point] = observe_mount(
                            geometry, chart, head, head_radius, point
                        )[2]
                if accessory["joint"] == "flex":
                    coordinates, _, _ = accessory["flex_frame"]
                    # A bent cross section cannot exceed its neutral-axis
                    # arc distance plus its transverse offset.
                    extent = float(np.abs(coordinates).sum(axis=1).max())
                    for start, end, pivot in accessory.get("rigid_parts", ()):
                        extent = max(extent, float(
                            np.abs(pivot).sum()
                            + np.linalg.norm(coordinates[start:end] - pivot, axis=1).max()
                        ))
                else:
                    extent = float(np.linalg.norm(accessory["vertices"], axis=1).max())
                radius = radii[mount] * accessory["scale"]
                thickness = max(
                    style["materials"][part.get("material", accessory["material"])]["thickness"]
                    for part in accessory["paths"]
                )
                reach = max(reach, radius * (extent + accessory["stroke"] / 2 + 4 * thickness))
        pad = math.ceil(max(manifest["unit"] / 10, reach) + 2)
        # Source motion descriptors already identify equivalent poses in
        # registered coordinates. Pin only boundaries shared across sources.
        motion = json.loads((root / "assets/naiwa/motion.json").read_text(encoding="utf-8"))
        stride = motion["featureSize"] // 2
        boundaries = {}
        for name, clip in clips.items():
            features = b64decode(motion["clips"][name]["features"])
            for i in {0, len(clip["sequence"]) - 1}:
                signature = features[i * stride : (i + 1) * stride]
                boundaries.setdefault(signature, set()).add((clip["file"], clip["sequence"][i]))
        # A shared boundary owns one canonical anatomical rig. Choose
        # the least expensive source atlas for equal registered descriptors.
        source_cost = {
            c["file"]: c["columns"] * c["rows"] * c["w"] * c["h"] * c["rasterScale"]**2
            for c in clips.values()
        }
        shared_boundaries = {}
        for group in boundaries.values():
            if len({file for file, _ in group}) < 2:
                continue
            owner = min(group, key=lambda frame: (source_cost[frame[0]], frame))
            shared_boundaries.update({frame: owner for frame in group})
        return cls(
            root,
            clips,
            style,
            min(c["x"] for c in clips.values()) - pad,
            min(c["y"] for c in clips.values()) - pad,
            max(c["x"] + c["w"] for c in clips.values()) + pad,
            max(c["y"] + c["h"] for c in clips.values()) + pad,
            pad,
            manifest["unit"],
            radii,
            shared_boundaries,
        )
