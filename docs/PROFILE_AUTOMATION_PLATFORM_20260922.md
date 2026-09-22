# Deterministic GitHub Profile Automation Platform — v56

## Scope

This authority applies only to the `Xalzeroph/Xalzeroph` profile repository. It does not install workflows into ordinary repositories and it does not use AI, LLMs, generative models, or semantic model APIs. Other public repositories are read-only data sources.

## Architecture

The profile is a deterministic data product, not a collection of independent README widgets.

```text
GitHub public state
  -> acquire
  -> normalize
  -> derive
  -> history + event stream + project graph
  -> visual model
  -> render SVG/GIF/archive assets
  -> structural + raster QA
  -> publish changed bytes only
```

Every layer talks only to the adjacent layer. Renderers do not call public APIs. Data collectors do not decide layout. Validators do not mutate generated state.

## Generated authorities

- `profile-data.json` — current normalized state plus deterministic platform model.
- `.profile-state.json` — source/render snapshot authority.
- `.profile-platform-state.json` — platform snapshot authority for deterministic diffs.
- `data/profile/history.jsonl` — one compact longitudinal snapshot per UTC day, capped at ten years.
- `data/profile/events.json` — bounded event stream.
- `data/profile/analytics.json` — deterministic growth, activity, diversity, concentration, longevity, shipping, collaboration and momentum metrics.
- `data/profile/graph.json` — project graph derived from topics, technologies, dependencies, language and lexical metadata.
- `data/profile/change-graph.json` — semantic hash per information domain.
- `data/profile/archive.json` — monthly and annual Time Machine summaries.
- `data/profile/source-cache.json` — repository-manifest cache with HTTP validators.
- `data/profile/visual-qa.json` — machine-readable visual/motion contract report.

## Acquisition

GitHub remains the primary authority. The profile repository may read public repository metadata and selected public manifests: package.json, pyproject.toml, requirements.txt, Cargo.toml, go.mod, Maven/Gradle, CMake and container manifests. The manifest layer derives technologies and dependency overlap without requiring downstream repositories to maintain profile-specific metadata.

Repository push timestamps act as coarse cache fingerprints. HTTP ETag validators are retained for manifest requests. Unchanged repositories reuse their deterministic projection.

## Longitudinal state

Actions convert ephemeral API state into durable history. Daily snapshots capture followers, public repositories, stars, forks, active repositories, contribution totals, active days, releases, indexed external pull requests, achievement count, language count and topic count.

The hourly schedule remains reconciliation. At most one longitudinal heartbeat is materialized per UTC day when source state is otherwise unchanged.

Monthly and annual aggregates drive Time Machine posters under `assets/archive/`. Archive surfaces are historical projections, not second owners of current facts.

## Deterministic analytics

The platform derives:

- star, follower and fork velocity;
- contribution density and active-day ratio;
- normalized activity burstiness;
- active-repository ratio and median inactivity;
- language, research-topic and technology entropy;
- star Gini coefficient and top-repository concentration;
- weighted portfolio age;
- release cadence;
- collaboration externality;
- per-repository momentum;
- next natural star milestone.

No subjective skill percentages are generated.

## Project graph and physical semantics

Graph edges combine topic overlap, detected technology overlap, dependency overlap, lexical repository metadata and shared primary language. Node physics expose deterministic mass, luminosity, orbit radius, orbit phase, spectral class and adoption halo. Stable repository identity seeds prevent arbitrary reshuffling when unrelated state changes.

This graph is the authority for spatial rendering. The Galaxy now consumes node physics and relation edges as a label-free constellation overlay instead of inventing a second per-surface importance model.

## Event stream

The platform emits bounded deduplicated events:

- `RepositoryCreated`
- `RepositoryActivated`
- `RepositoryDormant`
- `ReleasePublished`
- `StarMilestone`
- `AchievementUnlocked`
- `LanguageEntered`
- `TopicEntered`
- `ExternalPRMerged`

Events record real public state transitions only. Activity consumes the bounded stream as a label-free meteor-event layer; milestone/release/achievement events may change pulse strength but never fabricate activity or create issues/PRs/commits for engagement.

## Change graph

Information domains are hashed by semantic owner: identity, portfolio, research, open source, activity, adoption, archive and navigation. Git publishes changed bytes only; the domain graph additionally records where semantic state changed so later render scheduling can be selective without coupling acquisition to rendering.

## Mobile animation transport

GitHub clients are not equally reliable at playing SMIL SVG. Desktop remains raw animated SVG. Hero, Galaxy and Research mobile sources receive deterministic animated GIF fallbacks captured from the real SVG animation in headless Chromium. A fallback is rebuilt only when its source SVG hash changes.

The GIF is a transport fallback, not a second design.

## Visual QA

QA has two levels.

1. Structural QA parses generated SVG and enforces render contract, valid viewBox, reduced-motion support, animation presence, primary-surface text/color/geometric budgets and motion statistics.
2. Raster QA renders representative dark/light/mobile surfaces with librsvg, validates non-empty output and builds dark/light contact sheets as workflow artifacts.

PR previews therefore contain both generated source assets and real raster evidence.

## Visual budgets

The platform records a global color budget dominated by neutral values with restrained blue, violet, cyan and warm accents. It also records a per-domain motion budget: Hero and Galaxy carry the highest energy; Research and Activity are medium; Systems, Open Source and Observatory are restrained; Navigation and Archive are lowest.

These budgets prevent progressive animation inflation from destroying hierarchy. Current visual integration also projects workflow health into Systems, manifest-derived technology signals into Capability Field, longitudinal adoption into Observatory, and month/year history into Archive without creating duplicate top-level modules.

## Temporal model

The current date yields deterministic day-of-year, quarter and annual phase. Time may influence subtle phase/orientation parameters but must not replace persistent visual identity or introduce manually curated seasonal themes.

## Publishing discipline

Scheduled runs are reconciliation, not activity generation. Within a UTC day, identical source state and identical generated bytes produce no commit. A new daily history point is a real archive mutation and may produce one archive commit.

The profile workflow uses the profile owner identity already established by the repository.

## Non-goals

- no AI or LLM inference;
- no workflows in ordinary repositories;
- no activity farming;
- no synthetic achievements or guessed achievement progress;
- no duplicated facts across information domains;
- no third-party stat-card dependency for GitHub-native facts;
- no manually maintained per-project profile metadata when public repository state can derive it.
