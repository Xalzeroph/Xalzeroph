"""Run the profile's production commands as dependency-ready build stages."""

import argparse
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from time import perf_counter

from .runtime import Task, run_graph, worker_capacity


def execute(root, name, command, slots=None, capture=False):
    env = os.environ.copy()
    if slots is not None:
        env.update(
            PROFILE_CPU_SLOTS=str(slots),
            OPENBLAS_NUM_THREADS="1", OMP_NUM_THREADS="1", MKL_NUM_THREADS="1",
        )
    started = perf_counter()
    completed = subprocess.run(
        command, cwd=root, env=env, check=True, text=True,
        stdout=subprocess.PIPE if capture else None,
    )
    print(json.dumps({"buildStage": name, "seconds": perf_counter() - started}), flush=True)
    return completed.stdout.strip() if capture else None


def preparation_tasks(root, collect, enrich, types):
    node = shutil.which("node") or "node"
    native = root / "python/profile_atelier/naiwa/source_assets.py"
    atlas = root / "assets/naiwa"
    manifest = json.loads((atlas / "manifest.json").read_text(encoding="utf-8"))
    # The native generator holds unique decoded cells and the destination
    # atlas concurrently. Estimate from the actual physical source lattice.
    footprint = 2 * max(
        clip["w"] * clip["h"] * clip["rasterScale"]**2 * clip["columns"] * clip["rows"] * 4
        for clip in manifest["clips"].values()
    )
    tasks = {
        "native-atlases": Task(
            lambda: execute(root, "native-atlases", [sys.executable, str(native), str(atlas)], 1),
            memory=footprint,
        ),
    }
    if types:
        def typecheck():
            execute(root, "typecheck", [node, "node_modules/typescript/bin/tsc", "--noEmit"], 1)
            execute(root, "module-import", [node, "--input-type=module", "-e",
                    "await import('./src/cli/render.mjs')"], 1)
        tasks["types"] = Task(typecheck)
    if collect:
        tasks["collect"] = Task(lambda: execute(
            root, "collect", [node, "src/cli/update.mjs"], 1,
        ))
    if enrich:
        tasks["enrich"] = Task(
            lambda: execute(root, "enrich", [node, "src/cli/enrich.mjs"], 1),
            dependencies=("collect",) if collect else (),
        )
    return tasks


def materialize(root, blender):
    scene = root / "python/profile_atelier/scenes/atelier.py"
    plan = execute(root, "scene-plan", [sys.executable, str(scene), "--plan", str(root)], capture=True)
    if plan == "true":
        execute(root, "scenes", [
            sys.executable, str(scene), "--render", blender, str(root),
        ], worker_capacity())


def digest_products(root):
    # The public documents refer to content-addressed SVGs; compare their
    # references and the world state without rescanning every binary asset.
    digest = hashlib.sha256()
    locales = json.loads((root / "src/presentation/locales.json").read_text(encoding="utf-8"))
    for name in [*(locale["file"] for locale in locales), "data/profile/naiwa-world.json"]:
        digest.update((root / name).read_bytes())
    return digest.hexdigest()


def compose(root, replay):
    node = shutil.which("node") or "node"
    world = root / "data/profile/naiwa-world.json"
    prior = world.read_bytes() if replay and world.exists() else None

    def render(name):
        started = perf_counter()
        execute(root, name, [node, "src/cli/render.mjs"])
        return perf_counter() - started

    first = render("compose")
    if not replay:
        return
    cold_identity = digest_products(root)
    # Replay the same incoming world, not a second simulation tick. Keep
    # every materialized cache; measure a fresh process with warm assets.
    if prior is None:
        world.unlink(missing_ok=True)
    else:
        world.write_bytes(prior)
    warm = render("warm-replay")
    report = {
        "firstSeconds": first, "warmSeconds": warm,
        "sameProducts": cold_identity == digest_products(root),
    }
    print(json.dumps({"buildBenchmark": report}), flush=True)
    summary = os.environ.get("GITHUB_STEP_SUMMARY")
    if summary:
        with open(summary, "a", encoding="utf-8") as output:
            output.write(
                "\n### Compiler replay\n\n"
                f"First composition: {first:.3f} s; warm composition: {warm:.3f} s. "
                f"Identical public references/world: {report['sameProducts']}.\n"
            )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stage", choices=("prepare", "compose", "all"))
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--collect", action="store_true")
    parser.add_argument("--enrich", action="store_true")
    parser.add_argument("--types", action="store_true")
    parser.add_argument("--replay", action="store_true")
    parser.add_argument("--blender", default=shutil.which("blender") or "blender")
    args = parser.parse_args()
    root = args.root.resolve()
    if args.stage == "compose":
        compose(root, args.replay)
        return
    tasks = preparation_tasks(root, args.collect, args.enrich, args.types)
    if args.stage == "all":
        capacity = worker_capacity()
        # Scene data depend on the normalized snapshot, not on the native
        # sprite sources. Both prerequisites join at the composition node.
        snapshot = ("enrich",) if args.enrich else ("collect",) if args.collect else ()
        tasks["scenes"] = Task(
            lambda: materialize(root, args.blender), dependencies=snapshot, cpus=capacity,
        )
        tasks["compose"] = Task(
            lambda: compose(root, args.replay), dependencies=tuple(tasks), cpus=capacity,
        )
        node = shutil.which("node") or "node"
        for script in ("validate-snapshot", "validate-profile", "validate-platform"):
            tasks[script] = Task(
                lambda script=script: execute(root, script, [node, f"src/cli/{script}.mjs"], 1),
                dependencies=("compose",),
            )
    run_graph(tasks)


if __name__ == "__main__":
    main()
