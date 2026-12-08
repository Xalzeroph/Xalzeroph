"""Structural Atelier: native 3D scenes from the public profile snapshot."""

import math, json, hashlib, sys, ast
from functools import cache
from pathlib import Path
from math import sin, cos, pi, sqrt

PLAN = "--plan" in sys.argv
RENDER = "--render" in sys.argv
ROOT = Path(sys.argv[-1] if PLAN or RENDER else sys.argv[sys.argv.index("--") + 1]).resolve()
D = json.loads((ROOT / "profile-data.json").read_text(encoding="utf-8"))
OUT = ROOT / "assets" / "atelier"
OUT.mkdir(parents=True, exist_ok=True)
CACHE = OUT / "scene-hashes.json"
previous = json.loads(CACHE.read_text()) if CACHE.exists() else {}
source = Path(__file__).read_text(encoding="utf-8")
module = ast.parse(source)
definitions = {n.name: n for n in module.body if isinstance(n, ast.FunctionDef)}


@cache
def definition_source(name):
    node = definitions[name]
    dependencies = tuple(
        n.id for n in ast.walk(node) if isinstance(n, ast.Name) and n.id in definitions
    )
    return ast.get_source_segment(source, node), dependencies


def digest(fn, data, view):
    pending = [fn.__name__, "begin", "finish", "export_spatial"]
    used = {}
    while pending:
        name = pending.pop()
        if name in used:
            continue
        used[name], dependencies = definition_source(name)
        pending.extend(dep for dep in dependencies if dep not in used)
    return hashlib.sha256(
        json.dumps([used, data, view], sort_keys=True, ensure_ascii=False).encode()
    ).hexdigest()


def linear(v):
    return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4


def color(h):
    return tuple(linear(int(h[i : i + 2], 16) / 255) for i in (1, 3, 5))


def mat(name, h, metal=0, rough=0.35):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get("Principled BSDF")
    p.inputs["Base Color"].default_value = (*color(h), 1)
    p.inputs["Metallic"].default_value = metal
    p.inputs["Roughness"].default_value = rough
    return m


def mesh(name, verts, faces, m, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.update()
    o = bpy.data.objects.new(name, data)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(m)
    for f in data.polygons:
        f.use_smooth = smooth
    return o


def curve(name, pts, r, m, closed=False):
    c = bpy.data.curves.new(name, "CURVE")
    c.dimensions = "3D"
    c.bevel_depth = r
    c.bevel_resolution = 2
    c.resolution_u = 12
    sp = c.splines.new("POLY")
    sp.points.add(len(pts) - 1)
    for p, v in zip(sp.points, pts):
        p.co = (*v, 1)
    sp.use_cyclic_u = closed
    o = bpy.data.objects.new(name, c)
    bpy.context.collection.objects.link(o)
    o.data.materials.append(m)
    return o


def ball(name, p, r, m):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r, location=p)
    o = bpy.context.object
    o.name = name
    o.data.materials.append(m)
    for f in o.data.polygons:
        f.use_smooth = True
    return o


def cube(name, p, dim, m, bevel=0.025):
    bpy.ops.mesh.primitive_cube_add(size=1, location=p)
    o = bpy.context.object
    o.name = name
    o.dimensions = dim
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    o.data.materials.append(m)
    if bevel:
        b = o.modifiers.new("Precision edge", "BEVEL")
        b.width = bevel
        b.segments = 2
        o.modifiers.new("Weighted normals", "WEIGHTED_NORMAL")
    return o


def label(name, p, size, m):
    c = bpy.data.curves.new(str(name), "FONT")
    c.body = str(name)
    c.size = size
    c.align_x = "CENTER"
    c.align_y = "CENTER"
    o = bpy.data.objects.new("Index " + str(name), c)
    bpy.context.collection.objects.link(o)
    o.location = p
    o.data.materials.append(m)
    labels.append(o)
    return o


def arc(a, b, lift):
    a, b = Vector(a), Vector(b)
    return [a.lerp(b, t / 40) + Vector((0, 0, lift * sin(pi * t / 40))) for t in range(41)]


def aim(o, p):
    o.rotation_euler = (Vector(p) - o.location).to_track_quat("-Z", "Y").to_euler()


def begin(dark):
    global S, M, labels
    bpy.ops.wm.read_factory_settings(use_empty=True)
    S = bpy.context.scene
    labels = []
    S.render.engine = "CYCLES"
    S.cycles.samples = 32
    S.cycles.use_denoising = True
    S.cycles.adaptive_threshold = 0.05
    S.render.resolution_x = 1000
    S.render.resolution_y = 680
    S.render.resolution_percentage = 100
    S.render.image_settings.file_format = "PNG"
    S.render.image_settings.color_mode = "RGBA"
    S.render.film_transparent = True
    S.world = bpy.data.worlds.new("Studio world")
    S.world.use_nodes = True
    S.world.node_tree.nodes["Background"].inputs[0].default_value = (0.23, 0.23, 0.23, 1)
    S.world.node_tree.nodes["Background"].inputs[1].default_value = 0.65
    S.view_settings.view_transform = "AgX"
    S.view_settings.look = "AgX - Medium High Contrast"
    # Neutral optical foundations with localized spectral materials.
    M = {
        "paper": mat("Ground", "#171717" if dark else "#eeeeee", 0, 0.78),
        "ink": mat("Engraved graphite", "#dedede" if dark else "#272727", 0.04, 0.42),
        "silver": mat("Satin titanium", "#dadada" if dark else "#a3a3a3", 0.54, 0.29),
        "white": mat("Porcelain", "#f0f0f0" if dark else "#e4e4e4", 0.08, 0.32),
        "highlight": mat("Champagne titanium", "#d9b17a" if dark else "#b28b5b", 0.30, 0.32),
        "accent": mat("Polished graphite", "#b9b9b9" if dark else "#555555", 0.35, 0.31),
        "black": mat("Carbon", "#656565" if dark else "#979797", 0.18, 0.38),
    }
    # Each colored material has a neutral studio light response, never a tinted scene background.
    spectral = {
        "jade": ("Brushed jade", "#8fbaaa", "#4b8470"),
        "copper": ("Satin copper", "#cda17d", "#986747"),
        "violet": ("Amethyst alloy", "#b9a1ce", "#806393"),
        "slate": ("Mineral blue", "#9ab4c9", "#597e9b"),
        "rose": ("Rose quartz", "#c9989e", "#a36370"),
        "olive": ("Sage alloy", "#b5bf91", "#788852"),
    }
    for key, (name, night, day) in spectral.items():
        M[key] = mat(name, night if dark else day, 0.22, 0.34)


def export_spatial(filename, anchors, low, high):
    # Export the exact evaluated scene, including modifier geometry, for the browser.
    import gzip, struct
    import numpy as np

    if filename.stem.rsplit("-", 1)[0] not in {"works", "theory"}:
        return
    meta = {
        "anchors": anchors,
        "low": [float(low.x), float(low.z), float(low.y)],
        "high": [float(high.x), float(high.z), float(high.y)],
    }
    header = json.dumps(meta, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    deps = bpy.context.evaluated_depsgraph_get()

    def srgb(v):
        return 12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055

    with (
        filename.with_suffix(".mesh.gz").open("wb") as raw,
        gzip.GzipFile(filename="", fileobj=raw, mode="wb", compresslevel=6, mtime=0) as out,
    ):
        out.write(struct.pack("<I", len(header)))
        out.write(header)
        for obj in S.objects:
            if obj.type not in {"MESH", "CURVE"}:
                continue
            evaluated = obj.evaluated_get(deps)
            geo = evaluated.to_mesh()
            try:
                geo.calc_loop_triangles()
                n = len(geo.loop_triangles)
                if not n:
                    continue
                verts = np.empty(len(geo.vertices) * 3, dtype=np.float32)
                geo.vertices.foreach_get("co", verts)
                normals = np.empty(len(geo.corner_normals) * 3, dtype=np.float32)
                geo.corner_normals.foreach_get("vector", normals)
                indices = np.empty(n * 3, dtype=np.int32)
                geo.loop_triangles.foreach_get("vertices", indices)
                loops = np.empty(n * 3, dtype=np.int32)
                geo.loop_triangles.foreach_get("loops", loops)
                materials = np.empty(n, dtype=np.int32)
                geo.loop_triangles.foreach_get("material_index", materials)
                matrix = np.array(evaluated.matrix_world, dtype=np.float32)
                pos = verts.reshape(-1, 3)[indices] @ matrix[:3, :3].T + matrix[:3, 3]
                norm = normals.reshape(-1, 3)[loops] @ np.linalg.inv(matrix[:3, :3])
                norm /= np.maximum(np.linalg.norm(norm, axis=1, keepdims=True), 1e-12)
                palette = []
                for material in geo.materials:
                    node = (
                        material.node_tree.nodes.get("Principled BSDF")
                        if material and material.use_nodes
                        else None
                    )
                    rgba = node.inputs["Base Color"].default_value if node else (0.5, 0.5, 0.5, 1)
                    palette.append([srgb(float(v)) for v in rgba[:3]])
                if not palette:
                    palette = [(0.6, 0.6, 0.6)]
                colors = np.array(palette, dtype=np.float32)[np.repeat(materials, 3)]
                result = np.empty((n * 3, 9), dtype="<f4")
                result[:, :3] = pos[:, [0, 2, 1]]
                result[:, 3:6] = norm[:, [0, 2, 1]]
                result[:, 6:] = colors
                out.write(memoryview(result).cast("B"))
            finally:
                evaluated.to_mesh_clear()


def finish(filename, view=(7, -10, 8)):
    bpy.context.view_layer.update()
    points = [
        o.matrix_world @ Vector(v)
        for o in S.objects
        if o.type in {"MESH", "CURVE"}
        for v in o.bound_box
    ]
    if not points:
        points = [Vector((-1, -1, -1)), Vector((1, 1, 1))]
    low = Vector(tuple(min(p[i] for p in points) for i in range(3)))
    high = Vector(tuple(max(p[i] for p in points) for i in range(3)))
    center = (low + high) * 0.5
    bpy.ops.object.camera_add(location=center + Vector(view).normalized() * 20)
    cam = bpy.context.object
    aim(cam, center)
    S.camera = cam
    cam.data.type = "ORTHO"
    q = cam.rotation_euler.to_quaternion()
    inv = q.inverted()
    projected = [inv @ (p - center) for p in points]
    aspect = S.render.resolution_x / S.render.resolution_y
    cam.data.ortho_scale = (
        max(
            max(p.x for p in projected) - min(p.x for p in projected),
            (max(p.y for p in projected) - min(p.y for p in projected)) * aspect,
        )
        * 1.15
    )
    bpy.context.view_layer.update()
    from bpy_extras.object_utils import world_to_camera_view

    # The composition uses the same physical camera projection as the render.
    coordinates = {}
    spatial_anchors = {}
    for o in labels:
        v = world_to_camera_view(S, cam, o.location)
        coordinates[o.data.body] = [round(v.x, 6), round(1 - v.y, 6)]
        spatial_anchors[o.data.body] = [
            float(o.location.x),
            float(o.location.z),
            float(o.location.y),
        ]
        bpy.data.objects.remove(o, do_unlink=True)
    return_data = coordinates
    export_spatial(filename, spatial_anchors, low, high)
    for name, p, energy, size in [
        ("Key", (-5, -4, 10), 2100, 5),
        ("Fill", (7, -2, 5), 1250, 7),
        ("Rim", (1, 7, 8), 2800, 4),
    ]:
        bpy.ops.object.light_add(type="AREA", location=center + Vector(p))
        l = bpy.context.object
        l.name = name
        l.data.energy = energy
        l.data.shape = "DISK"
        l.data.size = size
        aim(l, center)
    S.render.filepath = str(filename)
    bpy.ops.render.render(write_still=True)
    return return_data


def ring(name, p, r, material, tilt=0):
    x, y, z = p
    curve(
        name,
        [
            (
                x + r * cos(i * pi / 48),
                y + r * sin(i * pi / 48) * cos(tilt),
                z + r * sin(i * pi / 48) * sin(tilt),
            )
            for i in range(96)
        ],
        0.012,
        material,
        True,
    )


def works(data):
    """A single articulated portfolio atlas, category sectors and measured modules."""
    from collections import defaultdict

    groups = defaultdict(list)
    for item in data["items"]:
        groups[item["kind"]].append(item)
    palette = {
        "publication": "copper",
        "original": "jade",
        "forked": "slate",
        "infrastructure": "olive",
        "project": "jade",
        "model": "slate",
        "dataset": "copper",
        "space": "rose",
        "writing": "olive",
    }
    adjacency = defaultdict(list)
    strength = defaultdict(float)
    for edge in data["edges"]:
        a, b, w = edge["source"], edge["target"], float(edge["weight"])
        adjacency[a].append((w, b))
        adjacency[b].append((w, a))
        strength[a] += w
        strength[b] += w

    def ordered_group(items):
        lookup = {v["title"]: v for v in items}
        seen = set()
        result = []
        for root in sorted(lookup, key=lambda n: (-strength[n], n)):
            stack = [root]
            while stack:
                n = stack.pop()
                if n in seen or n not in lookup:
                    continue
                seen.add(n)
                result.append(lookup[n])
                stack.extend(
                    b for _, b in sorted(adjacency[n], key=lambda v: (v[0], v[1])) if b not in seen
                )
        return result

    ordered = [(k, ordered_group(v)) for k, v in sorted(groups.items())]
    count = max(1, len(data["items"]))
    positions = {}
    # Arc-length parameterization guarantees room for every module; no repository-specific recipes.
    radius = max(2.7, 0.72 * count / (2 * pi))
    theta = 0
    rings = (radius * 0.39, radius * 0.62, radius * 0.87, radius * 1.14)
    for j, r in enumerate(rings):
        ring(
            "Shared coordinate family " + str(j),
            (0, 0, 0.04 + j * 0.035),
            r,
            M["silver" if j % 2 == 0 else "black"],
        )
        for q in range(4):
            a = pi * q / 2
            curve(
                "Coordinate tick",
                [
                    (r * cos(a), r * sin(a), 0.09),
                    ((r + 0.075) * cos(a), (r + 0.075) * sin(a), 0.09),
                ],
                0.012,
                M["white"],
            )
    for k, items in ordered:
        mat = M[palette.get(k, "silver")]
        span = 2 * pi * len(items) / count
        steps = max(8, math.ceil(span * 28))
        # Broad satin sector ribbon with precision-machined top and bottom rail.
        arcpts = [(theta + span * j / steps) for j in range(steps + 1)]
        verts = [
            (r * cos(a), r * sin(a), z)
            for z in (0.04, 0.14)
            for r in (radius * 0.91, radius * 1.05)
            for a in arcpts
        ]
        n = len(arcpts)
        faces = []
        for j in range(n - 1):
            faces.extend(
                [
                    (j, j + 1, n + j + 1, n + j),
                    (2 * n + j, 3 * n + j, 3 * n + j + 1, 2 * n + j + 1),
                    (j, 2 * n + j, 2 * n + j + 1, j + 1),
                    (n + j, n + j + 1, 3 * n + j + 1, 3 * n + j),
                ]
            )
        faces.extend([(0, n, 3 * n, 2 * n), (n - 1, 2 * n - 1, 4 * n - 1, 3 * n - 1)])
        mesh(k + " category sector", verts, faces, mat)
        for j, item in enumerate(items):
            a = theta + span * (j + 0.5) / len(items)
            u = (cos(a), sin(a))
            v = (-sin(a), cos(a))
            x, y = radius * u[0], radius * u[1]
            z = 0.24
            positions[item["title"]] = (x, y, z + 0.34)
            # Category-specific geometry on a common coordinate frame.
            o = cube(item["title"], (x, y, z), (0.64, 0.48, 0.16), M["silver"], 0.035)
            o.rotation_euler.z = a
            if k == "dataset":
                for layer in range(3):
                    bpy.ops.mesh.primitive_cylinder_add(
                        vertices=48,
                        radius=0.22,
                        depth=0.055,
                        location=(x, y, z + 0.13 + 0.085 * layer),
                    )
                    bpy.context.object.data.materials.append(mat)
            elif k == "model":
                vs = [
                    (x + 0.21 * cos(q * pi / 3), y + 0.21 * sin(q * pi / 3), z + 0.28)
                    for q in range(6)
                ]
                for q, pt in enumerate(vs):
                    ball("Model node", pt, 0.065, mat)
                    curve("Model edge", [pt, vs[(q + 1) % 6]], 0.016, M["white"])
                ball("Model core", (x, y, z + 0.28), 0.09, mat)
            elif k == "publication" or k == "writing":
                for layer in range(3):
                    o = cube(
                        "Paper folio",
                        (x, y, z + 0.12 + layer * 0.035),
                        (0.40, 0.30, 0.025),
                        mat if layer == 2 else M["white"],
                        0.009,
                    )
                    o.rotation_euler.z = a + 0.08 * layer
            elif k == "forked":
                for sign in (-1, 1):
                    pt = (x + sign * 0.17 * v[0], y + sign * 0.17 * v[1], z + 0.25)
                    ball("Fork branch", pt, 0.07, mat)
                    curve("Fork edge", [(x, y, z + 0.12), pt], 0.025, mat)
            else:
                cap = cube("Colored work surface", (x, y, z + 0.13), (0.50, 0.37, 0.08), mat, 0.026)
                cap.rotation_euler.z = a
                if k == "infrastructure":
                    for j2 in range(3):
                        q = (j2 - 1) * 0.13
                        ball(
                            "Infrastructure node",
                            (x + q * v[0], y + q * v[1], z + 0.23),
                            0.055,
                            mat,
                        )
                else:
                    ball("Work contact", (x, y, z + 0.24), 0.08, M["white"])
            ring("Work coordinate", (x, y, z + 0.20), 0.30, mat, 0.25)
            inner = (radius * 0.62 * u[0], radius * 0.62 * u[1], 0.12)
            curve(
                "Category radial coordinate",
                [(inner[0], inner[1], 0.12), (x * 0.84, y * 0.84, 0.12), (x, y, z - 0.08)],
                0.018,
                mat,
            )
            for sign in (-1, 1):
                p = (x + sign * 0.25 * v[0], y + sign * 0.25 * v[1], z + 0.035)
                cube("Precision terminal", p, (0.085, 0.085, 0.065), M["highlight"], 0.012)
            label("work:" + item["title"], (x, y, z + 0.32), 0.12, M["ink"])
        for r in (radius * 0.70, radius * 0.77):
            curve(k + " sector guide", [(r * cos(a), r * sin(a), 0.22) for a in arcpts], 0.014, mat)
        theta += span
    # Similarity edges are measured by the public graph; they are undirected,
    # not claims about software dependencies. Curves are lifted above the coordinate plane.
    for edge in data["edges"]:
        a, b = positions.get(edge["source"]), positions.get(edge["target"])
        if a is None or b is None:
            continue
        weight = float(edge["weight"])
        curve(
            "Observed similarity", arc(a, b, 0.25 + 0.9 * weight), 0.018 + 0.050 * weight, M["jade"]
        )
    # The common mathematical origin is a coordinate frame, not a fabricated dependency.
    for i in range(8):
        a = 2 * pi * i / 8
        curve(
            "Reference meridian",
            [
                (
                    radius * 0.36 * cos(t * pi / 48) * cos(a),
                    radius * 0.36 * cos(t * pi / 48) * sin(a),
                    0.38 + radius * 0.36 * sin(t * pi / 48),
                )
                for t in range(96)
            ],
            0.013,
            M["silver"],
            True,
        )
    for i in range(5):
        v = (i - 2) * 0.27
        rr = radius * 0.36 * sqrt(1 - v * v)
        ring("Reference latitude", (0, 0, 0.38 + radius * 0.36 * v), rr, M["black"])
    ball("Common origin", (0, 0, 0.38), radius * 0.115, M["highlight"])
    for i in range(3):
        a = 2 * pi * i / 3
        curve(
            "Reference axis",
            [(0, 0, 0.38), (radius * 0.5 * cos(a), radius * 0.5 * sin(a), 0.38)],
            0.016,
            M["silver"],
        )


def composition(data):
    # Angular extent encodes the exact observed source fraction. No artificial minimum slice.
    total = sum(r["bytes"] for r in data)
    if not total:
        return
    theta = -pi / 2
    for r in data:
        extent = 2 * pi * r["bytes"] / total
        if extent <= 0:
            continue
        steps = max(2, math.ceil(extent * 40))
        outer = 1.68
        inner = 0.93
        z = 0.25
        angles = [theta + extent * j / steps for j in range(steps + 1)]
        verts = [
            (radius * cos(a), radius * sin(a), h)
            for h in (0, z)
            for radius in (inner, outer)
            for a in angles
        ]
        n = steps + 1
        faces = []
        for j in range(steps):
            faces.extend(
                [
                    (j, j + 1, n + j + 1, n + j),
                    (2 * n + j, 3 * n + j, 3 * n + j + 1, 2 * n + j + 1),
                    (j, 2 * n + j, 2 * n + j + 1, j + 1),
                    (n + j, n + j + 1, 3 * n + j + 1, 3 * n + j),
                ]
            )
        faces.extend([(0, n, 3 * n, 2 * n), (n - 1, 3 * n - 1, 4 * n - 1, 2 * n - 1)])
        # The same Linguist pigment drives the planar legend and the solid.
        # Satin finish preserves hue under the studio lighting.
        material = mat(r["name"] + " satin alloy", r["color"], 0.20, 0.43)
        mesh(r["name"], verts, faces, material)
        mid = theta + extent / 2
        label("language:" + r["name"], (1.33 * cos(mid), 1.33 * sin(mid), z), 0.15, M["ink"])
        theta += extent
    ring("Inner reference", (0, 0, 0.28), 0.88, M["silver"])
    ring("Outer graduated reference", (0, 0, 0.04), 1.78, M["black"])
    # Twenty equal arc intervals are a measurement scale, not separate data.
    for i in range(20):
        a = -pi / 2 + 2 * pi * i / 20
        major = i % 5 == 0
        curve(
            "Percentage tick " + str(i * 5),
            [(r * cos(a), r * sin(a), 0.04) for r in (1.78, 1.92 if major else 1.85)],
            0.012 if major else 0.007,
            M["silver"] if major else M["black"],
        )


def theory(data):
    # All concepts inhabit one spatial structure with an explicit conceptual progression.
    S.render.resolution_y = 860
    palette = ["silver", "slate", "jade", "accent"]
    orders = {"mathematics": (0, 1, 2, 3), "science": (2, 3, 0, 1), "engineering": (1, 2, 3, 0)}

    def path(name, points, m, r=0.023, closed=False):
        curve(name, points, r, m, closed)

    def glyph(tier, j, x, z, m):
        def p(a, b, c):
            return (x + a, b, z + c)

        def wire(name, points, r=0.023, closed=False):
            path(name, [p(*v) for v in points], m, r, closed)

        def dot(name, a, b, c, r=0.075):
            ball(name, p(a, b, c), r, m)

        def block(name, a, b, c, dim, mat=None):
            cube(name, p(a, b, c), dim, mat or m, 0.025)

        def orbit(name, rx, ry, z, shift=0):
            wire(
                name,
                [
                    (rx * cos(t * pi / 48), ry * sin(t * pi / 48), z + shift * sin(t * pi / 48))
                    for t in range(96)
                ],
                0.018,
                True,
            )

        if tier == "mathematics":
            if j == 0:
                vs = [(0.70 * cos(k * pi / 3), 0.70 * sin(k * pi / 3), 0.48) for k in range(6)]
                for k, v in enumerate(vs):
                    dot("Group element", *v)
                    wire("Generator", [v, vs[(k + 1) % 6]])
                    if k < 3:
                        wire("Involution", [v, vs[k + 3]], 0.014)
            elif j == 1:
                n = 22
                vs = [
                    p(
                        a / 11 - 0.95,
                        b / 11 - 0.95,
                        0.18
                        + 0.54 * sin((a / 11 - 0.95) * 2.5) * cos((b / 11 - 0.95) * 2.5)
                        + 0.55,
                    )
                    for a in range(n)
                    for b in range(n)
                ]
                fs = [
                    (a * n + b, (a + 1) * n + b, (a + 1) * n + b + 1, a * n + b + 1)
                    for a in range(n - 1)
                    for b in range(n - 1)
                ]
                mesh("Continuous scalar field", vs, fs, m, True)
                for k in range(0, n, 4):
                    path("Coordinate line", [vs[k * n + b] for b in range(n)], M["silver"], 0.012)
                    path("Coordinate line", [vs[a * n + k] for a in range(n)], M["silver"], 0.012)
            elif j == 2:
                n = 48
                q = 20
                vs = [
                    p(
                        (0.58 + 0.22 * cos(2 * pi * b / q)) * cos(2 * pi * a / n),
                        (0.58 + 0.22 * cos(2 * pi * b / q)) * sin(2 * pi * a / n),
                        0.48 + 0.22 * sin(2 * pi * b / q),
                    )
                    for a in range(n)
                    for b in range(q)
                ]
                fs = [
                    (
                        a * q + b,
                        ((a + 1) % n) * q + b,
                        ((a + 1) % n) * q + (b + 1) % q,
                        a * q + (b + 1) % q,
                    )
                    for a in range(n)
                    for b in range(q)
                ]
                mesh("Embedded torus", vs, fs, m, True)
                for b in (0, 5, 10, 15):
                    path(
                        "Coordinate circle",
                        [vs[a * q + b] for a in range(n)],
                        M["silver"],
                        0.012,
                        True,
                    )
            else:
                for k in range(-4, 5):
                    a = k * 0.19
                    h = 0.92 * math.exp(-a * a / 0.28)
                    block("Probability mass", a, 0, h / 2, (0.15, 0.42, h))
                wire(
                    "Density",
                    [
                        (a / 50 - 0.95, -0.30, 0.92 * math.exp(-((a / 50 - 0.95) ** 2) / 0.28))
                        for a in range(96)
                    ],
                    0.033,
                )
        elif tier == "science":
            if j == 0:
                for sign in (-1, 1):
                    wire(
                        "Phase trajectory",
                        [
                            (
                                0.75 * sin(t * 0.075),
                                0.52 * sin(t * 0.15),
                                0.58 + 0.42 * cos(t * 0.075) + sign * 0.06,
                            )
                            for t in range(170)
                        ],
                        0.024,
                    )
                dot("State", 0, 0, 1, 0.10)
            elif j == 1:
                for k in range(7):
                    a = (k - 3) * 0.23
                    block("Symbol", a, 0.15, 0.20 + (0.23 if k % 3 else 0.0), (0.15, 0.32, 0.34))
                wire(
                    "Signal",
                    [(a / 65 - 0.75, -0.45, 0.50 + 0.26 * sin(a * 0.27)) for a in range(100)],
                    0.025,
                )
            elif j == 2:
                vs = [
                    (-0.72, -0.25, 0.25),
                    (-0.72, 0.24, 0.7),
                    (0, 0, 0.45),
                    (0, 0.36, 0.95),
                    (0.72, -0.20, 0.28),
                    (0.72, 0.25, 0.72),
                ]
                for a, b in [(0, 2), (1, 2), (1, 3), (2, 4), (2, 5), (3, 5)]:
                    wire("Computation edge", [vs[a], vs[b]])
                for v in vs:
                    dot("Compute node", *v, 0.09)
            else:
                for a, b in [(-0.58, -0.36), (0.58, -0.36), (0.58, 0.36), (-0.58, 0.36)]:
                    block("Control stage", a, b, 0.42, (0.30, 0.26, 0.24))
                wire(
                    "Closed feedback",
                    [
                        (-0.58, -0.36, 0.42),
                        (0.58, -0.36, 0.42),
                        (0.58, 0.36, 0.42),
                        (-0.58, 0.36, 0.42),
                    ],
                    0.033,
                    True,
                )
                wire("Reference", [(-0.9, -0.36, 0.42), (-0.58, -0.36, 0.42)], 0.022)
        else:
            if j == 0:
                block("Agent body", 0, 0, 0.42, (0.64, 0.54, 0.65))
                block("Sensor head", 0, 0, 0.83, (0.48, 0.44, 0.28), M["silver"])
                for sign in (-1, 1):
                    dot("Sensor", sign * 0.17, -0.24, 0.85, 0.09)
                    wire(
                        "Observation ray",
                        [(sign * 0.17, -0.24, 0.85), (sign * 0.64, -0.70, 0.98)],
                        0.015,
                    )
                    block("Actuator", sign * 0.42, 0, 0.25, (0.15, 0.47, 0.22))
                orbit("Embodied action envelope", 0.79, 0.65, 0.13)
            elif j == 1:
                block("Antenna base", 0, 0, 0.10, (0.55, 0.55, 0.14), M["silver"])
                for k in range(4):
                    a = (k - 1.5) * 0.25
                    block("Radiating element", a, 0, 0.46, (0.09, 0.12, 0.70))
                for k in range(1, 4):
                    wire(
                        "Wavefront",
                        [
                            (k * 0.23 * cos(t * pi / 48), -0.04, k * 0.23 * sin(t * pi / 48) + 0.72)
                            for t in range(49)
                        ],
                        0.018,
                    )
            elif j == 2:
                block("Circuit substrate", 0, 0, 0.13, (1.62, 1.05, 0.16), M["silver"])
                block("Integrated circuit", 0, 0, 0.29, (0.52, 0.46, 0.17))
                for k in range(4):
                    a = (k - 1.5) * 0.11
                    for sign in (-1, 1):
                        wire(
                            "Copper trace",
                            [
                                (sign * 0.26, a, 0.23),
                                (sign * 0.51, a, 0.23),
                                (sign * 0.66, a * 1.7, 0.23),
                            ],
                            0.018,
                        )
                        block(
                            "Terminal",
                            sign * 0.68,
                            a * 1.7,
                            0.25,
                            (0.09, 0.08, 0.035),
                            M["highlight"],
                        )
            else:
                for k in range(3):
                    block(
                        "Software layer",
                        0,
                        0,
                        0.23 + k * 0.28,
                        (1.24, 0.76, 0.13),
                        m if k == 1 else M["silver"],
                    )
                    for a in (-0.36, 0, 0.36):
                        block("Module", a, -0.11, 0.33 + k * 0.28, (0.21, 0.28, 0.06), m)
                for a in (-0.48, 0.48):
                    wire("Interface", [(a, -0.37, 0.23), (a, -0.37, 0.82)], 0.018)
        label("theory:" + tier + ":" + str(j), p(0, -0.83, -0.25), 0.1, M["ink"])

    tiers = ("mathematics", "science", "engineering")
    step = 2.50
    # An expanding coordinate fan: algebra, analysis, geometry and probability
    # share a common abstract space, not four asserted one-to-one causal chains.
    widths = (1.86, 2.13, 2.38)
    for i, tier in enumerate(tiers):
        z = i * step
        width = widths[i]
        for j, k in enumerate(orders[tier]):
            x = (j - 1.5) * width
            glyph(tier, j, x, z, M[palette[k]])
            # Local coordinate halo, not a pedestal. Leave front labels unobstructed.
            ring("Local conceptual domain", (x, 0, z - 0.07), 0.81, M["black"])
            ball("Domain coordinate", (x, 0.83, z - 0.07), 0.045, M["highlight"])
        points = [
            (width * (q / 50 * 3.7 - 1.85), 0.87 + 0.14 * sin(q * pi / 50), z - 0.07)
            for q in range(51)
        ]
        curve("Common level coordinate", points, 0.022, M["silver"])
        if i < len(tiers) - 1:
            # A smooth manifold joins entire levels. No individual discipline
            # is asserted to exclusively determine the next one.
            for k in range(7):
                a = (k - 3) / 3
                pts = []
                for q in range(65):
                    u = q / 64
                    v = u * u * (3 - 2 * u)
                    spread = (1 - v) * width + v * widths[i + 1]
                    pts.append(
                        (
                            1.64 * a * spread,
                            0.96 + 0.56 * sin(pi * u) * (1 - a * a),
                            z + step * u - 0.07,
                        )
                    )
                curve(
                    "Conceptual abstraction trajectory",
                    pts,
                    0.012 if k % 2 else 0.021,
                    M["slate"] if k % 2 else M["highlight"],
                )
            for k in range(3):
                u = (k + 1) / 4
                v = u * u * (3 - 2 * u)
                spread = (1 - v) * width + v * widths[i + 1]
                curve(
                    "Manifold coordinate",
                    [
                        (
                            1.64 * (q / 32 - 1) * spread,
                            0.96 + 0.56 * sin(pi * u) * (1 - (q / 32 - 1) ** 2),
                            z + step * u - 0.07,
                        )
                        for q in range(65)
                    ],
                    0.009,
                    M["silver"],
                )


def hero_art(data):
    """One open spiral manifold, with matter and fabricated relations on its surface."""
    import random

    S.render.resolution_x = 1440
    S.render.resolution_y = 640
    S.render.image_settings.compression = 90
    S.cycles.samples = 64
    S.cycles.adaptive_threshold = 0.025
    S.view_settings.exposure = -0.9
    surface = mat("Nebular mineral glass", "#365877", 0.46, 0.28)
    p = surface.node_tree.nodes.get("Principled BSDF")
    p.inputs["Transmission Weight"].default_value = 0.22
    p.inputs["Coat Weight"].default_value = 0.3
    nodes = surface.node_tree.nodes
    links = surface.node_tree.links
    uv = nodes.new("ShaderNodeTexCoord")
    tex = nodes.new("ShaderNodeTexNoise")
    tex.inputs["Scale"].default_value = 4.6
    tex.inputs["Detail"].default_value = 4
    links.new(uv.outputs["Generated"], tex.inputs["Vector"])
    ramp = nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.15
    ramp.color_ramp.elements[0].color = (*color("#172B49"), 1)
    ramp.color_ramp.elements[1].position = 0.85
    ramp.color_ramp.elements[1].color = (*color("#64889B"), 1)
    e = ramp.color_ramp.elements.new(0.46)
    e.color = (*color("#414568"), 1)
    links.new(tex.outputs["Fac"], ramp.inputs[0])
    links.new(ramp.outputs["Color"], p.inputs["Base Color"])
    satin = mat("Blue titanium", "#658BAB", 0.66, 0.32)
    copper = mat("Muted rose gold", "#B39782", 0.64, 0.32)
    ink = mat("Deep sapphire", "#314E6B", 0.5, 0.29)
    star = mat("Subdued starlight", "#6DA7D2", 0.1, 0.4)
    sp = star.node_tree.nodes.get("Principled BSDF")
    sp.inputs["Emission Color"].default_value = (*color("#7CB4E4"), 1)
    sp.inputs["Emission Strength"].default_value = 0.7
    # A single connected, continuously varying surface. The entire object shares
    # the same parameters, rather than assigning a separate spatial region to each idea.
    turns = 2.35
    extent = 2 * pi * turns

    def point(t, u):
        a = extent * t + 0.40
        r = 0.32 + 3.90 * t**1.05
        width = 0.46 * (sin(pi * t) ** 0.5) + 0.035
        r += width * u * cos(0.7 * a + 0.25)
        z = 0.16 * sin(a) + 0.56 * sin(0.55 * a) + width * u * sin(0.7 * a + 0.25)
        z += 0.12 * u * u * sin(2 * a)
        return (1.40 * r * cos(a), 0.80 * r * sin(a), z)

    n = 360
    m = 24
    vs = [point(i / n, 2 * j / m - 1) for i in range(n + 1) for j in range(m + 1)]
    fs = [
        (i * (m + 1) + j, (i + 1) * (m + 1) + j, (i + 1) * (m + 1) + j + 1, i * (m + 1) + j + 1)
        for i in range(n)
        for j in range(m)
    ]
    o = mesh("One continuous spiral manifold", vs, fs, surface, True)
    mod = o.modifiers.new("Optical shell thickness", "SOLIDIFY")
    mod.thickness = 0.025

    # Fine etched lines follow the material coordinates; no separate wire bundle.
    def lifted(t, u, h=0.030):
        x, y, z = point(t, u)
        return (x, y, z + h)

    for j in range(9):
        u = (j - 4) / 4
        curve(
            "Embedded longitudinal coordinate",
            [lifted(i / n, u) for i in range(n + 1)],
            0.009 if j % 4 else 0.015,
            satin if j % 4 else copper,
        )
    for j in range(4, 70):
        t = j / 74
        # Alternating cross-connections on the very same surface.
        if j % 4 == 0:
            curve(
                "Etched transverse coordinate",
                [lifted(t, k / 16 - 1) for k in range(33)],
                0.008,
                satin,
            )
        else:
            u = -0.75 + 0.5 * (j % 3)
            curve(
                "Precision branching trace",
                [
                    lifted(t, u),
                    lifted(t + 0.005, u),
                    lifted(t + 0.005, u + 0.42),
                    lifted(t + 0.012, u + 0.42),
                ],
                0.010,
                copper if j % 5 == 0 else ink,
            )
    # Matter and precision contacts are instances of the common surface coordinates.
    rng = random.Random(77)
    verts = []
    faces = []
    indices = []
    for i in range(1050):
        t = rng.uniform(0.025, 0.995)
        u = rng.uniform(-1.8, 1.8)
        x, y, z = point(t, u)
        if i < 850:
            x += rng.gauss(0, 0.11)
            y += rng.gauss(0, 0.12)
            z += rng.gauss(0, 0.11)
            r = rng.uniform(0.009, 0.026)
            mat_index = 0
        else:
            u = rng.choice([-0.75, -0.25, 0.25, 0.75])
            x, y, z = lifted(t, u, 0.05)
            r = rng.uniform(0.020, 0.037)
            mat_index = 1
        q = len(verts)
        verts.extend(
            [
                (x + r, y, z),
                (x - r, y, z),
                (x, y + r, z),
                (x, y - r, z),
                (x, y, z + r),
                (x, y, z - r),
            ]
        )
        faces.extend(
            tuple(q + k for k in f)
            for f in (
                (0, 2, 4),
                (2, 1, 4),
                (1, 3, 4),
                (3, 0, 4),
                (2, 0, 5),
                (1, 2, 5),
                (3, 1, 5),
                (0, 3, 5),
            )
        )
        indices.extend([mat_index] * 8)
    o = mesh("Matter and fabricated contacts on the common manifold", verts, faces, star, True)
    o.data.materials.append(copper)
    for f, idx in zip(o.data.polygons, indices):
        f.material_index = idx


jobs = {
    "works": (
        works,
        {
            "items": [
                {
                    "kind": v.get("repositoryClass", v["kind"])
                    if v["kind"] == "project"
                    else v["kind"],
                    "title": v["title"],
                }
                for v in D["platform"]["works"]["items"]
            ],
            "edges": D["platform"]["projectGraph"]["edges"],
        },
        (3, -8, 10),
    ),
    "composition": (
        composition,
        [
            {
                "name": v["name"],
                "bytes": v["bytes"],
                "color": D["visualModel"]["languageColorAuthority"]["colors"].get(v["name"], "#a3a3a3"),
            }
            for v in D["languages"]
        ],
        (3, -7, 10),
    ),
}
jobs["theory"] = (theory, {"tiers": ["mathematics", "science", "engineering"]}, (0, -10, 2.8))
jobs["hero-art"] = (hero_art, {"concept": "one open spiral manifold"}, (0, -5.5, 10))


def outputs(key):
    return [OUT / f"{key}-{theme}.png" for theme in ("light", "dark")]


def spatial_outputs(key):
    return [p.with_suffix(".mesh.gz") for p in outputs(key)] if key in {"works", "theory"} else []


def anchorfile(key):
    return OUT / f"{key}-anchors.json"


def changed_scenes():
    return [
        key for key, (fn, data, view) in jobs.items()
        if previous.get(key) != digest(fn, data, view)
        or any(not p.is_file() for p in outputs(key) + spatial_outputs(key))
        or not anchorfile(key).is_file()
    ]


def publish_scene_index():
    result = {key: digest(fn, data, view) for key, (fn, data, view) in jobs.items()}
    temporary = CACHE.with_suffix(".tmp")
    temporary.write_text(json.dumps(result, indent=2) + "\n", encoding="utf-8")
    temporary.replace(CACHE)
    for file in OUT.glob("*.png"):
        if file.stem.rsplit("-", 1)[0] not in jobs:
            file.unlink()
    for file in OUT.glob("*-anchors.json"):
        if file.name[:-13] not in jobs:
            file.unlink()


if PLAN:
    print(str(bool(changed_scenes())).lower())
    sys.exit(0)

if RENDER:
    from concurrent.futures import ThreadPoolExecutor
    import subprocess
    from profile_atelier.runtime import worker_capacity

    pending = changed_scenes()
    if pending:
        capacity = worker_capacity()
        count = min(len(pending), capacity)
        threads, remainder = divmod(capacity, count)
        blender = sys.argv[sys.argv.index("--render") + 1]

        def render_scene(item):
            index, key = item
            subprocess.run([
                blender, "-b", "--factory-startup", "-t", str(threads + (index % count < remainder)),
                "--python-exit-code", "1", "--python", str(Path(__file__).resolve()),
                "--", str(ROOT), key,
            ], check=True)

        # An independent process owns one complete light/dark scene pair.
        # Slot-specific queues prevent Blender thread oversubscription.
        def render_slot(slot):
            for index in range(slot, len(pending), count):
                render_scene((index, pending[index]))

        with ThreadPoolExecutor(max_workers=count) as pool:
            list(pool.map(render_slot, range(count)))
        publish_scene_index()
    sys.exit(0)

import bpy
from mathutils import Vector

key = sys.argv[sys.argv.index("--") + 2]
fn, data, view = jobs[key]
for theme, file in zip(("light", "dark"), outputs(key)):
    begin(theme == "dark")
    fn(data)
    anchors = finish(file, view)
    if theme == "light":
        anchorfile(key).write_text(
            json.dumps(anchors, ensure_ascii=False, sort_keys=True) + "\n", encoding="utf-8"
        )
print("ATELIER", key, digest(fn, data, view), flush=True)
