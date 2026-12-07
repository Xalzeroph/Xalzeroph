# Development

## Toolchain

Use Node.js 22, the package manager pinned in `package.json`, and Python
3.12 through uv. Install dependencies from their existing lockfiles.

```sh
pnpm install --frozen-lockfile
uv sync --locked --group dev
```

Blender has its own pinned runtime and interpreter. See the
[update workflow](../.github/workflows/update-profile.yml) for the actual
renderer version and scene-generation invocation.

## Commands

| Command | Purpose |
| --- | --- |
| `pnpm run profile:plan` | Reconcile committed build inputs with the published receipt |
| `pnpm run profile:update` | Acquire and normalize public source data |
| `pnpm run profile:platform` | Derive history, graphs and analytics |
| `pnpm run profile:render` | Compile both profile languages and device/theme variants |
| `pnpm run profile:validate` | Check published snapshot and artifact contracts |
| `pnpm run profile:brand` | Regenerate the local Simple Icons catalog |
| `pnpm run profile:qa -- current` | Rasterize profile surfaces for visual QA |
| `pnpm run typecheck` | Check strict TypeScript modules |
| `pnpm run format` | Apply Biome and Ruff formatting |
| `pnpm run check` | Check types and source formatting |

For local rendering from the committed snapshot, run:

```sh
pnpm run profile:render
pnpm run profile:validate
```

Source collection requires the appropriate GitHub token and owner context.
Publishing requires authorized credentials; do not commit them. The Hub
publisher uses the locked publish dependency group:

```sh
uv run --locked --no-default-groups --group publish python huggingface/publish.py
```

## Code conventions

Use kebab-case JavaScript and TypeScript filenames, snake_case Python
modules, camelCase JavaScript identifiers, and PascalCase types. Name
operations by responsibility: fetch, derive, sample, plan, compile,
render, and publish. Prefer one authoritative implementation per
operation and explicit state ownership. Explain coordinate conventions,
algorithmic invariants and numerical trade-offs in concise English.

Keep generated pages separate from source changes. Do not commit transient
virtual environments, caches or QA raster output. Verify actual output
using the existing commands and report the specific workflow or measurements.
The account-level [contribution guide](https://github.com/Xalzeroph/.github/blob/main/CONTRIBUTING.md)
provides the shared collaboration conventions.
