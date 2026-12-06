"""One-time extraction of the wardrobe compiler into explicit modules."""
import ast
from pathlib import Path
import re
import textwrap

source = Path("scripts/build-naiwa-wardrobe.py").read_text(encoding="utf-8")
tree = ast.parse(source)
nodes = {node.name: node for node in tree.body if isinstance(node, ast.FunctionDef)}
lines = source.splitlines(keepends=True)
root = Path("python/profile_atelier")
wardrobe = root / "wardrobe"
for package in (root, root / "source", root / "scenes", root / "naiwa", root / "textures", wardrobe):
    package.mkdir(parents=True, exist_ok=True)
    (package / "__init__.py").write_text('"""Profile atelier computation modules."""\n', encoding="utf-8")

def extract(name):
    node = nodes[name]
    return "".join(lines[node.lineno - 1:node.end_lineno])

def write(name, content):
    (wardrobe / name).write_text(content.strip() + "\n", encoding="utf-8")

renames = {
    "smooth": "smoothstep", "mix": "interpolate_color", "native_frame": "read_native_frame",
    "canvas": "render_pose_canvas", "center": "weighted_centroid",
    "geometry": "measure_silhouette", "head_path": "solve_head_path",
    "crown": "locate_crown_contact", "body_chart": "project_body_coordinates",
    "body_contact": "locate_body_contact", "limb_contact": "locate_limb_contact",
    "flow": "estimate_optical_flow", "sample": "sample_field", "grad": "image_gradient",
    "registered_poses": "track_attachment_poses", "decorate": "composite_accessories",
    "registered": "materialize_registered_frame", "pack_cells": "pack_texture_cells",
    "encode": "encode_texture_request",
}

def rename(text):
    import io
    import tokenize
    tokens = []
    for token in tokenize.generate_tokens(io.StringIO(text).readline):
        if token.type == tokenize.NAME and token.string in renames:
            token = token._replace(string=renames[token.string])
        tokens.append(token)
    return tokenize.untokenize(tokens)

def functions(names):
    return "\n\n".join(extract(name) for name in names)

def context_function(name, names, replacements=None):
    text = extract(name)
    text = text.replace("def " + name + "(", "def " + name + "(context, ", 1)
    # Only rewrite free variables, not local assignments or strings.
    node = ast.parse(text).body[0]
    import io
    import tokenize
    offsets = [0]
    for row in text.splitlines(keepends=True):
        offsets.append(offsets[-1] + len(row))
    edits = []
    assigned = {n.id for n in ast.walk(node) if isinstance(n, ast.Name) and isinstance(n.ctx, ast.Store)}
    for item in ast.walk(node):
        if isinstance(item, ast.Name) and isinstance(item.ctx, ast.Load) and item.id in names and item.id not in assigned:
            start = offsets[item.lineno-1] + item.col_offset
            end = offsets[item.end_lineno-1] + item.end_col_offset
            edits.append((start,end,"context."+(replacements or {}).get(item.id,item.id)))
        if isinstance(item, ast.Call) and isinstance(item.func, ast.Name) and item.func.id in {"native_frame","canvas","decorate","registered","registered_poses","encode"}:
            start = offsets[item.func.end_lineno-1]+item.func.end_col_offset
            edits.append((start+1,start+1,"context, "))
    for start,end,value in sorted(edits, reverse=True):
        text=text[:start]+value+text[end:]
    return rename(text)

write("context.py", '''"""Source atlas ownership and immutable appearance configuration."""
from dataclasses import dataclass, field
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image

@dataclass(slots=True)
class WardrobeContext:
    root: Path
    clips: dict
    style: dict
    left: int
    top: int
    right: int
    bottom: int
    pad: int
    sources: dict[str, Image.Image] = field(default_factory=dict)
    dressed: dict = field(default_factory=dict)

    @classmethod
    def load(cls, root: Path) -> "WardrobeContext":
        manifest = json.loads((root / "assets/naiwa/manifest.json").read_text(encoding="utf-8"))
        clips = manifest["clips"]
        style = json.loads((root / "assets/naiwa/appearance.json").read_text(encoding="utf-8"))
        for role in style["roles"].values():
            role["accessories"].sort(key=lambda accessory: accessory["depth"] != "rear")
            for accessory in role["accessories"]:
                paths = accessory["paths"]
                vertices = np.asarray([point for part in paths for point in part["points"]], dtype=np.float32)
                accessory["vertices"] = vertices
                accessory["ends"] = np.cumsum([0] + [len(part["points"]) for part in paths])
                accessory["stroke"] = max((part.get("width", 0.) for part in paths), default=0.)
                accessory["bend"] = np.maximum(0., -vertices[:, 1]) ** 2
        return cls(root, clips, style,
                   min(c["x"] for c in clips.values()),
                   min(c["y"] for c in clips.values()),
                   max(c["x"] + c["w"] for c in clips.values()),
                   max(c["y"] + c["h"] for c in clips.values()),
                   math.ceil(manifest["unit"] / 10))
''')
write("optics.py", '"""Optical flow and image-domain differential operators."""\nimport cv2\nimport numpy as np\n\n'+rename(functions(["flow","sample","grad"])))
write("geometry.py", '"""Silhouette measurements and intrinsic attachment coordinates."""\nimport cv2\nimport math\nimport numpy as np\nfrom .optics import sample_field\n\n'+rename(functions(["smooth","center","geometry","crown","body_chart","body_contact","limb_contact"])))
write("materials.py", '"""Local material shading and premultiplied-alpha compositing."""\nimport cv2\nimport math\nimport numpy as np\nfrom PIL import Image, ImageDraw\nfrom .geometry import smoothstep\nfrom .optics import image_gradient\n\n'+rename(functions(["mix","srgb_to_linear","linear_to_srgb"]))+'\n\nSRGB8 = srgb_to_linear(np.arange(256, dtype=np.float32) / 255)\n\n'+context_function("decorate",{"style"}))
write("frames.py", '"""Decode and materialize contact-registered source frames."""\nfrom PIL import Image\nfrom .materials import composite_accessories\n\n'+'\n\n'.join(context_function(name,{"ROOT","sources","clips","left","top","right","bottom","pad","dressed"},{"ROOT":"root"}) for name in ["native_frame","canvas","registered"]))
write("tracking.py", '"""Sequence-level head tracking and local attachment registration."""\nimport math\nimport numpy as np\nfrom .frames import render_pose_canvas\nfrom .geometry import measure_silhouette, locate_crown_contact, project_body_coordinates, locate_body_contact, locate_limb_contact\nfrom .optics import estimate_optical_flow, sample_field, image_gradient\n\n'+rename(extract("head_path"))+'\n\n'+context_function("registered_poses",{"style"}))
write("packing.py", '"""Compare regular and compact rectangular texture layouts."""\nimport math\nfrom PIL import Image\n\n'+rename(extract("pack_cells")))
write("encoding.py", '"""Encode sparse texture requests under a display-domain error bound."""\nimport hashlib\nimport io\nimport math\nimport numpy as np\nfrom PIL import Image, ImageChops, ImageStat\nfrom .frames import materialize_registered_frame\nfrom .packing import pack_texture_cells\n\n'+context_function("encode",{"ROOT","clips","left","top","right","bottom"},{"ROOT":"root"}))
tail=source[source.index("batches={}", source.index("# Track each source sequence")):]
tail=rename(tail)
for old,new in {"ROOT":"context.root","clips":"context.clips","sources":"context.sources","dressed":"context.dressed"}.items():
    tail=re.sub(r"\b"+old+r"\b",new,tail)
# Rewrite call sites at the orchestration boundary.
for name in ("materialize_registered_frame","track_attachment_poses","render_pose_canvas"):
    tail=tail.replace(name+"(", name+"(context, ")
tail=tail.replace("pool.map(encode_texture_request,batch)","pool.map(partial(encode_texture_request, context), batch)")
write("compiler.py", '''"""Compile requested wardrobe atlases and return their metadata on stdout."""
from concurrent.futures import ThreadPoolExecutor
from functools import partial
import hashlib
import json
import os
from pathlib import Path
import sys

import cv2

from .context import WardrobeContext
from .encoding import encode_texture_request
from .frames import materialize_registered_frame, render_pose_canvas
from .tracking import track_attachment_poses


def main() -> None:
    context = WardrobeContext.load(Path(sys.argv[1]))
    demand = json.load(sys.stdin)
    cv2.setNumThreads(1)
'''+textwrap.indent(tail,'    ')+'\n\nif __name__ == "__main__":\n    main()\n')
