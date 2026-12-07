# Architecture

The public profile is the output of a declarative, incremental compiler.
GitHub and Hugging Face use a common normalized source snapshot and
separate presentation and publication adapters.

## Data flow

```mermaid
flowchart TD
    A[External public sources] --> B[Acquisition]
    B --> C[Canonical profile snapshot]
    C --> D[Domain enrichment]
    D --> E[Presentation model]
    F[Visitor state] --> E
    E --> G[Artifact recipes]
    G --> H[Naiwa world and rendering]
    H --> I[Artifact store]
    I --> J[SVG delivery and README composition]
    J --> K[Git publication]
    K --> L[Hugging Face adapter]
    K --> M[Published build-input receipt]
    M --> N[Next build plan]
```

## Ownership

| Directory | Responsibility |
| --- | --- |
| `src/cli/` | Composition roots, build planning and execution |
| `src/core/` | Typed numerical, collection, hashing and storage primitives |
| `src/sources/` | External acquisition, request policy and source analysis |
| `src/domain/` | Profile, contribution and visitor domain state |
| `src/analytics/` | Historical statistics and portfolio graphs |
| `src/compiler/` | Dependency fingerprints, artifact recipes and static delivery |
| `src/presentation/` | Presentation model, visual policy, SVG and README composition |
| `src/naiwa/` | Habitat, population, memory, behavior, motion and simulation |
| `python/profile_atelier/` | Source analysis, raster and wardrobe compilation, native 3D scenes |
| `huggingface/` | Static Hub presentation and publishing adapter |
| `tools/` | Publication and visual QA entry points |
| `assets/`, `data/` | Source assets, generated artifacts and durable domain state |

The acquisition stage normalizes public information into `profile-data.json`.
Enrichment derives history, events, relationships and portfolio analytics.
Rendering constructs one presentation model, declares parameterized
artifact recipes, compiles the simulation, and delivers the results.

A build owns its artifact store and source fingerprints. Independent
dependency closures share module analysis without merging their dependency
boundaries. Published build-input receipts identify acquisition, platform,
and render inputs independently. Visitor state is reconciled from GitHub
rather than treated as an executable event payload.

The profile is served as static documents. Browser visits do not invoke
the compiler or initiate source collection. Git publication and Hub
publication are distinct transactions.

See [Compiler](COMPILER.md), [Simulation](SIMULATION.md),
[Rendering](RENDERING.md), and [Operations](OPERATIONS.md) for subsystem details.
