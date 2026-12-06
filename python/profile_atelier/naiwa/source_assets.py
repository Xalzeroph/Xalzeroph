"""Build native-source high-density texture atlases in fixed logical coordinates."""

import argparse, hashlib, json, math, shutil, subprocess, sys, tarfile, tempfile, urllib.request
from pathlib import Path
from PIL import Image

p = argparse.ArgumentParser()
p.add_argument("output", type=Path)
p.add_argument("--plan", action="store_true")
p.add_argument(
    "--source-dir",
    action="append",
    nargs=2,
    metavar=("REPOSITORY", "FRAME_DIRECTORY"),
    default=[],
    help="Use an already acquired pinned frame directory instead of downloading it",
)
a = p.parse_args()
source_dirs = {repo: Path(folder) for repo, folder in a.source_dir}
out = a.output
prior = json.loads((out / "manifest.json").read_text(encoding="utf-8"))
config = json.loads((out / "appearance.json").read_text(encoding="utf-8"))["raster"]
motion_script = Path(__file__).with_name("motion_features.py")
recipe = hashlib.sha256(
    Path(__file__).read_bytes()
    + motion_script.read_bytes()
    + json.dumps(config, sort_keys=True).encode()
    + json.dumps(prior["sources"], sort_keys=True).encode()
).hexdigest()
if a.plan:
    print("true" if prior.get("buildRecipe") != recipe else "false")
    sys.exit(0)
if prior.get("buildRecipe") == recipe:
    sys.exit(0)
unit = prior["unit"]
standing = unit * config["standingRatio"]
target = math.ceil(max(config["readingPixels"].values()) * config["devicePixelRatio"] / unit)
manifest = {
    "schema": 3,
    "unit": unit,
    "sources": prior["sources"],
    "buildRecipe": recipe,
    "clips": {},
}
canonical = {}


def bounds(im):
    return im.getchannel("A").point(lambda v: 255 if v > 16 else 0).getbbox()


def anchor(path):
    with Image.open(path) as source:
        x, y, X, Y = bounds(source.convert("RGBA"))
    return (x + X) / 2, Y, standing / (Y - y)


def extract(source, dest, prefix, suffix):
    if source["repo"] in source_dirs:
        return source_dirs[source["repo"]]
    # Download only pinned source snapshots, never the moving default branch.
    archive = dest / "source.tar.gz"
    url = "https://codeload.github.com/" + source["repo"] + "/tar.gz/" + source["commit"]
    with urllib.request.urlopen(url, timeout=120) as remote, archive.open("wb") as local:
        shutil.copyfileobj(remote, local)
    with tarfile.open(archive, "r:gz") as tar:
        for member in tar:
            path = member.name.split("/", 1)
            if len(path) != 2 or not member.isfile():
                continue
            name = path[1]
            if not name.startswith(prefix + "/") or not name.endswith(suffix):
                continue
            file = dest / name
            file.parent.mkdir(parents=True, exist_ok=True)
            with tar.extractfile(member) as original, file.open("wb") as target_file:
                shutil.copyfileobj(original, target_file)
    archive.unlink()
    return dest / prefix


def layout(n, w, h):
    # Search legal WebP grid dimensions, minimizing cells and decoded perimeter.
    lo = max(1, math.ceil(n / max(1, 16383 // h)))
    hi = min(n, 16383 // w)
    return min(
        range(lo, hi + 1), key=lambda c: (c * math.ceil(n / c), c * w + math.ceil(n / c) * h)
    )


def pack(name, files, fps, registration, destination):
    cx, cy, scale = registration
    boxes = []
    for path in files:
        with Image.open(path) as source:
            boxes.append(bounds(source.convert("RGBA")))
    valid = [b for b in boxes if b]
    x = math.floor(min(b[0] for b in valid) * scale - cx * scale) - 3
    y = math.floor(min(b[1] for b in valid) * scale - cy * scale) - 3
    X = math.ceil(max(b[2] for b in valid) * scale - cx * scale) + 3
    Y = math.ceil(max(b[3] for b in valid) * scale - cy * scale) + 3
    w, h = X - x, Y - y
    # Logical geometry is unchanged. Recover all meaningful original samples
    # up to the real high-DPI display requirement, not an arbitrary image size.
    density = max(1, min(target, math.ceil(1 / scale)))
    pw, ph = w * density, h * density
    unique = []
    ids = {}
    sequence = []
    for path, b in zip(files, boxes):
        f = Image.new("RGBA", (pw, ph))
        if b:
            l, t, r, d = b
            u = round(((l - cx) * scale - x) * density)
            v = round(((t - cy) * scale - y) * density)
            W = max(1, round(((r - cx) * scale - x) * density) - u)
            H = max(1, round(((d - cy) * scale - y) * density) - v)
            with Image.open(path) as source:
                f.paste(
                    source.convert("RGBA").crop(b).resize((W, H), Image.Resampling.LANCZOS), (u, v)
                )
        key = hashlib.sha256(f.tobytes()).digest()
        if key not in ids:
            ids[key] = len(unique)
            unique.append(f)
        sequence.append(ids[key])
    # Exact source-equivalent frame sets share one atlas and material track.
    # Frame order is expressed only in each clip's index sequence.
    keys = list(ids)
    identity = (x, y, w, h, density, tuple(sorted(keys)))
    if identity in canonical:
        owner, index = canonical[identity]
        base = manifest["clips"][owner]
        mapped = [index[keys[i]] for i in sequence]
        manifest["clips"][name] = {
            **base,
            "source": owner,
            "sequence": mapped,
            "frames": len(mapped),
            "fps": fps,
            "duration": max(1 / fps, (len(mapped) - 1) / fps),
        }
        print(name, "shares", owner, "frames", len(mapped), flush=True)
        return
    canonical[identity] = (name, ids)
    n = len(unique)
    columns = layout(n, pw, ph)
    rows = math.ceil(n / columns)
    atlas = Image.new("RGBA", (columns * pw, rows * ph))
    for i, im in enumerate(unique):
        atlas.paste(im, (i % columns * pw, i // columns * ph))
    file = destination / (name + ".webp")
    atlas.save(file, "WEBP", quality=88, alpha_quality=100, method=5, exact=False)
    manifest["clips"][name] = {
        "file": file.name,
        "columns": columns,
        "rows": rows,
        "frames": len(sequence),
        "unique": n,
        "sequence": sequence,
        "fps": fps,
        "duration": max(1 / fps, (len(sequence) - 1) / fps),
        "w": w,
        "h": h,
        "x": x,
        "y": y,
        "rasterScale": density,
        "sourcePixelsPerUnit": 1 / scale,
        "sha256": hashlib.sha256(file.read_bytes()).hexdigest(),
    }
    print(
        name,
        "logical",
        w,
        h,
        "raster",
        pw,
        ph,
        "source density",
        round(1 / scale, 3),
        "frames",
        len(sequence),
        "bytes",
        file.stat().st_size,
        flush=True,
    )


with tempfile.TemporaryDirectory(prefix="naiwa-source-") as temp:
    root = Path(temp)
    first = root / "main"
    second = root / "original"
    destination = root / "atlas"
    for folder in (first, second, destination):
        folder.mkdir()
    native = extract(prior["sources"][0], first, "assets", ".png")
    original = extract(prior["sources"][1], second, "naiwa_pet/frames_30fps", ".webp")
    reference = anchor(next((native / "idle_belly").glob("*.png")))
    frames = sorted(original.glob("naiwa_*.webp"))
    origin = anchor(frames[0])
    # The current manifest is the action registry, including its native rates.
    for name, c in prior["clips"].items():
        if name == "recover":
            continue
        if name == "original_laugh":
            pack(name, frames, c["fps"], origin, destination)
        else:
            pack(name, sorted((native / name).glob("*.png")), c["fps"], reference, destination)
    base = manifest["clips"]["original_laugh"]
    # Retain the authored source recovery suffix, independent of deduplication.
    count = prior["clips"]["recover"]["frames"]
    seq = list(reversed(base["sequence"][-count:]))
    manifest["clips"]["recover"] = {
        **base,
        "source": "original_laugh",
        "frames": len(seq),
        "sequence": seq,
        "duration": (len(seq) - 1) / base["fps"],
    }
    (destination / "manifest.json").write_text(
        json.dumps(manifest, separators=(",", ":")) + "\n", encoding="utf-8"
    )
    subprocess.run([sys.executable, str(motion_script), str(destination)], check=True)
    for file in destination.iterdir():
        shutil.copyfile(file, out / file.name)
    for file in {c["file"] for c in prior["clips"].values()} - {
        c["file"] for c in manifest["clips"].values()
    }:
        (out / file).unlink(missing_ok=True)
