# Architecture

The profile is a static, incremental compiler for a public research portfolio.
GitHub and Hugging Face share the canonical snapshot but use separate presentation
and publication adapters.

## Source layout

| Directory | Responsibility |
| --- | --- |
| `src/cli/` | Process entry points and build orchestration |
| `src/core/` | Typed numerical, collection, hashing and storage primitives |
| `src/sources/` | External data acquisition and repository analysis |
| `src/domain/` | Profile, contribution and visitor state |
| `src/analytics/` | Activity history and portfolio graphs |
| `src/compiler/` | Artifact ownership, dependency fingerprints and image delivery |
| `src/presentation/` | Visual policies, SVG components and README composition |
| `src/naiwa/` | Habitat, demography, behavior, planning, motion and actor compilation |
| `python/profile_atelier/` | Image processing, source analysis and Blender scenes |
| `huggingface/` | Static site adapter and publisher |
| `assets/`, `data/` | Source assets, generated artifacts and persistent snapshots |

## Build model

The update entry point collects independent external sources concurrently.
The domain snapshot normalizes the results. The enrichment entry point derives
history, graph relationships and portfolio statistics. The render entry point
constructs a shared presentation model, declares artifact recipes, compiles
Naiwa motion and materializes only changed recipes. The dependency graph
follows source imports and local resource references; the artifact store owns
fingerprints, concurrent execution and reclamation.

Naiwa geometry is derived from authored surfaces. Population, activity and
memory determine trajectories; the scheduler resolves temporal occupancy.
Motion sampling and timeline compilation are separate from appearance.
The Python wardrobe compiler owns contact registration, local material shading,
premultiplied-alpha compositing and sparse texture encoding. SVG actors consume
the resulting atlas metadata without duplicating the image processing.

## Development

Install the pinned toolchains, then run:

```sh
uv sync --locked --group dev
pnpm install --frozen-lockfile
pnpm run typecheck
pnpm run profile:render
pnpm run profile:validate
```

Use `pnpm run format` to format sources. TypeScript modules use strict checking;
the remaining native ESM modules run directly on Node.js 22. Python packages
are installed by uv. Blender retains its independent, pinned runtime.
See [development](DEVELOPMENT.md) for commands and conventions.
