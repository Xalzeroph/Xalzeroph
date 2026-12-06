#!/usr/bin/env bash
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
MODE="${1:-current}"
[[ "$MODE" == "baseline" || "$MODE" == "current" ]] || { echo "mode must be baseline or current" >&2; exit 1; }
command -v rsvg-convert >/dev/null || { echo "rsvg-convert is required" >&2; exit 1; }
pnpm exec node src/presentation/visual-inventory.mjs
uv run --locked python - "$MODE" <<'PY'
import concurrent.futures
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

mode = sys.argv[1]
root = pathlib.Path("profile-qa")
output = root / mode / "raster"
inventory = json.loads(pathlib.Path("data/profile/visual-qa.json").read_text(encoding="utf-8"))
surfaces = inventory["surfaces"]

def raster(surface):
    source = pathlib.Path(surface["file"])
    dest = output / source.with_suffix(".png")
    dest.parent.mkdir(parents=True, exist_ok=True)
    subprocess.run(["rsvg-convert", str(source), "-o", str(dest)], check=True)
    return source, dest

workers = int(os.environ.get("PROFILE_QA_JOBS") or (len(os.sched_getaffinity(0)) if hasattr(os, "sched_getaffinity") else os.cpu_count() or 1))
with concurrent.futures.ThreadPoolExecutor(max_workers=workers) as pool:
    results = list(pool.map(raster, surfaces))

if mode == "current" and shutil.which("compare"):
    report = []
    for source, dest in results:
        before = root / "baseline" / "raster" / source.with_suffix(".png")
        if not before.is_file():
            continue
        result = subprocess.run(["compare", "-metric", "RMSE", str(before), str(dest), "null:"], capture_output=True, text=True)
        metric = result.stderr.strip()
        match = re.search(r"\(([0-9.eE+-]+)\)", metric)
        report.append({"asset":str(source),"raw":metric,"rmseNormalized":float(match.group(1)) if match else None})
    values = [r["rmseNormalized"] for r in report if r["rmseNormalized"] is not None]
    (root / "visual-regression.json").write_text(json.dumps({"contract":"profile-raster-regression-v1","assets":report,"maxRmse":max(values) if values else None,"meanRmse":sum(values)/len(values) if values else None},indent=2)+"\n",encoding="utf-8")
print(f"Rasterized {len(results)} canonical published SVG surfaces.")
PY
