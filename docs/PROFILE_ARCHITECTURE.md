# Profile architecture

The profile is generated from a single public-data snapshot. GitHub README and
Hugging Face use distinct native presentation adapters, not distinct facts.

## Execution and ownership

1. `update-profile.mjs` starts independent source adapters concurrently.
   GitHub identity, activity and repository inventory, publications and feeds
   have explicit owners. `profile-snapshot-model.mjs` derives the snapshot
   and its history without network or filesystem calls.
2. `update-profile-platform.mjs` enriches the canonical snapshot with Git
   source objects, Hub works, analytics, history and graph relationships.
   Immutable Blob objects and default-tree identity are reused.
3. `atelier-scenes.py` plans and renders changed Blender scene inputs.
4. `apply-profile-art-direction.mjs` is the render composition root. It
   builds shared indexes and the Hub semantic projection, assembles the
   brand, panels, native cards and bilingual documents, then executes the
   declared asset recipes.
5. `profile-render-plan.mjs` owns SVG recipes; `profile-render-assets.mjs`
   owns source reads, content fingerprints, concurrent materialization and
   garbage collection. A recipe key includes the renderer module closure,
   asset identity and semantic/external dependencies.
6. `huggingface/publish.py` consumes the generated brand and
   `hub-presentation.json`; it only composes HTML and uploads referenced
   assets. It does not fetch or independently aggregate public work facts.

## Shared presentation

`profile-render-model.mjs` creates per-build semantic indexes.
`profile-hub-presentation.mjs` owns resource kinds, tags, relationships,
events and counter aggregation. `profile-presentation-text.mjs` owns common
text formatting. `profile-text-layout.mjs` owns the linear text-width and
line-breaking policy; current optical advances preserve the established
SVG layout. Changing to pinned font shaping is a visual design change and
is not silently substituted. `profile-render-primitives.mjs` owns geometry,
typography, theme and framing; `profile-render-markup.mjs` owns native
markup primitives.

Generated artifacts are not source inputs except for explicitly retained
artwork and immutable source assets. The current README references native
SVG directly. Retired overlays, old taxonomy and GIF routing are removed.

## Run

The Update profile workflow is the production entrypoint. The repository uses
uv for Python 3.12 and pnpm for Node.js 22; the only dependency authorities
are `pyproject.toml` / `uv.lock` and `package.json` / `pnpm-lock.yaml`.
Blender remains independently managed at its pinned release.

From the repository root:

```sh
uv sync --locked
pnpm install --frozen-lockfile
pnpm run profile:render
pnpm run profile:validate
```

The render command runs Node within uv's managed environment, so all Python
children use the same interpreter. `pnpm run profile:platform` enriches the
snapshot; `pnpm run profile:brand` rebuilds the icon catalog;
`pnpm run profile:qa -- current` performs the optional raster comparison
when the system raster tools are installed. Standalone Python tools are
invoked with `uv run --locked python scripts/<tool>.py`.
The separate Hub publisher uses the publish group only:

```sh
uv run --locked --no-default-groups --group publish python huggingface/publish.py
```

Change dependencies with uv or pnpm and commit the corresponding lockfile.
Routine production execution always consumes the committed locks.
