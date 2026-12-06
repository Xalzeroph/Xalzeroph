"""Data contracts for source registration and texture encoding."""

from collections.abc import Sequence
from typing import Literal, NotRequired, TypedDict

import numpy as np
from numpy.typing import NDArray
from PIL import Image

type FloatArray = NDArray[np.float32 | np.float64]
type Mount = tuple[str | float, ...]
type Palette = Sequence[float]
type FrameKey = tuple[str, tuple[float, ...], str, int]
type RegisteredFrame = tuple[Image.Image, int, int]
type Attachment = tuple[FloatArray, FloatArray, float, FloatArray]
type SourceFrame = tuple[str, int]
type MountObservation = tuple[FloatArray, FloatArray, float]
type Joint = Literal["fixed", "hinge", "flex"]
type Surface = Literal["near", "far"]
type Binding = tuple[Mount, str, Joint, float]
type Placement = tuple[int, int, int, int, int, int]


class SourceClip(TypedDict):
    file: str
    sequence: list[int]
    x: int
    y: int
    w: int
    h: int
    columns: int
    rows: int
    rasterScale: int
    fps: float


class SourceManifest(TypedDict):
    unit: int
    clips: dict[str, SourceClip]


class AccessoryPath(TypedDict):
    type: Literal["line", "polygon"]
    color: Literal["base"] | list[int]
    points: list[list[float]]
    width: NotRequired[float]
    surface: NotRequired[Surface]
    bind: NotRequired[list[list[str | float] | None]]
    rigidAt: NotRequired[list[float]]
    material: NotRequired[str]
    ocularSide: NotRequired[Literal[-1, 0, 1]]


class Accessory(TypedDict):
    anchor: list[str | float]
    material: str
    surface: Surface
    joint: Joint
    scale: float
    paths: list[AccessoryPath]
    vertices: NotRequired[FloatArray]
    ends: NotRequired[NDArray[np.intp]]
    stroke: NotRequired[float]
    flex_frame: NotRequired[tuple[FloatArray, FloatArray, float]]
    binding: NotRequired[Binding]
    bound_paths: NotRequired[tuple[int, ...]]
    rigid_parts: NotRequired[tuple[tuple[int, int, FloatArray], ...]]


class Material(TypedDict):
    flex: float
    thickness: float
    sheen: float
    roughness: float


class RoleAppearance(TypedDict):
    base: list[int]
    accessories: list[Accessory]


class MotionPolicy(TypedDict):
    playbackRate: float
    textureFps: float


class AppearanceCatalog(TypedDict):
    motion: MotionPolicy
    roles: dict[str, RoleAppearance]
    materials: dict[str, Material]


class BoundaryRig(TypedDict):
    head: FloatArray
    radius: float
    mounts: dict[Mount, MountObservation]


class AttachmentPose(TypedDict):
    contacts: dict[Mount, Attachment]
    face_view: tuple[float, int, FloatArray, float] | None
    head: FloatArray
    radius: float
    sway: dict[Binding, float]
    surfaces: dict[str, FloatArray]
    skin: FloatArray
    skin_gradient: FloatArray


class TextureRequest(TypedDict):
    role: str
    name: str
    indices: list[int]
    pixelNeed: float
    palette: list[float] | None
    frameRecipe: NotRequired[str]


class TextureMetadata(TypedDict):
    file: str
    atlasWidth: float
    atlasHeight: float
    cells: list[list[float]]
    rasterScale: float
    index: dict[int, int]
    texture: NotRequired[str]


type TextureDemand = dict[str, TextureRequest]
type EncodedTexture = tuple[str, TextureMetadata, bytes] | tuple[str, None, None]
