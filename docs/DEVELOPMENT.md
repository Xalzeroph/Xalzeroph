# Development

## Toolchain

Python 3.12 is managed by uv; Node.js 22 uses pnpm. Commit both lockfiles
when changing dependencies. Build scripts run against the locked environments.
Blender's Python interpreter belongs to the Blender installation, not the
project virtual environment.

| Command | Purpose |
| --- | --- |
| `pnpm run profile:update` | Collect and normalize the public snapshot |
| `pnpm run profile:platform` | Enrich the snapshot with source and graph analytics |
| `pnpm run profile:render` | Compile the bilingual profile |
| `pnpm run profile:validate` | Validate the existing published artifact contracts |
| `pnpm run profile:brand` | Refresh the local icon catalog |
| `pnpm run profile:qa -- current` | Compare rasterized SVG surfaces |
| `pnpm run typecheck` | Check strict TypeScript modules |
| `pnpm run format` | Apply Biome and Ruff formatting |

The Hugging Face publisher uses only the publish dependency group:

```sh
uv run --locked --no-default-groups --group publish python huggingface/publish.py
```

## Code conventions

Use kebab-case for JavaScript and TypeScript modules, snake_case for Python
modules, camelCase for JavaScript identifiers and PascalCase for types and
classes. Prefer names that identify the domain operation: fetch, read,
derive, estimate, sample, plan, schedule, compile, render or publish.

Keep mathematical operations pure where practical. Put stateful resource
ownership behind a single explicit interface. Avoid parallel implementations
of an existing operation. Keep types close to their consumers and use
interfaces only at real substitution or ownership boundaries.

Comments and docstrings are written in English. Explain algorithmic invariants,
coordinate conventions, complexity, numerical trade-offs and external
constraints. Do not restate syntax, narrate editing history or make unmeasured
performance claims. Preserve short mathematical notation when it improves
the correspondence between code and equations.

Use existing build commands and real generated output to verify changes.
Do not commit transient environments, caches or raster QA output.
