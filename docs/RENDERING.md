# Rendering and delivery

The presentation layer composes semantic SVG surfaces and native README
markup from a shared profile model. Locale, theme and viewport are
explicit rendering parameters rather than separate codebases.

Native three-dimensional scenes are compiled by the pinned Blender
runtime using `python/profile_atelier/scenes/atelier.py`. Scene input
fingerprints incorporate relevant Python definitions, scene parameters
and data. The scene planner is executed before launching the renderer.
The orchestrator runs only changed scenes, assigning disjoint CPU thread
budgets to independent Blender processes:

```sh
uv run --locked python python/profile_atelier/scenes/atelier.py --render /path/to/blender .
```

Native Naiwa motion atlases are generated from pinned source revisions
by `python/profile_atelier/naiwa/source_assets.py`. Motion descriptors and
contact registration feed the simulation and wardrobe pipeline. Source
frames, derived atlas data and final delivery encodings are distinct
representations. Stable texture pages belong to the physical source frame
lattice rather than a playback program. The finite current page catalog
is retained across builds and invalidated by its actual dependencies.

The wardrobe solver compiles a small C kernel on first use, using the
configured C compiler (or an installed Clang, GCC or MSVC toolchain).
It retains the linear-time tridiagonal algorithm and supports multiple
right-hand sides without a dense matrix. The binary is content-addressed
in the ignored build cache. No Python solver duplicate is maintained.

The final SVG delivery stage embeds texture data because SVG image
documents cannot rely on loading arbitrary external subresources.
Individual animated surfaces retain independent timelines; eligible
static surfaces and trace cards can share a document through SVG
view fragments. Image delivery metrics describe the resulting documents,
not actual network or browser decode timings.

The public profile uses generated image references and native HTML links.
Visual regression runs through `tools/visual-regression.sh`; the
committed profile validator checks the existing output references.
