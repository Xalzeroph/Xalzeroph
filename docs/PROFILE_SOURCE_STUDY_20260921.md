# Profile source study — 2026-09-21

This note records source-level patterns worth absorbing into this profile. It is not a visual inspiration board: the purpose is to identify durable mechanisms, ownership rules, and data-to-visual architectures.

## Design principle

The profile should not become a collage of third-party cards. Public GitHub/ORCID facts are normalized once, owned by one information domain, then rendered through first-party SVG/Markdown presenters. Motion should increasingly encode data rather than act as independent decoration. A refresh must preserve visual identity unless the underlying facts materially change.

## Source families reviewed

### Simon Willison — incremental factual publishing

The strongest mechanism is not the three-column README itself. The builder uses a persistent release cache, an hourly incremental scan with a multi-hour overlap, a full-scan escape hatch, batched GraphQL repository/release retrieval, retry/backoff, and marker-scoped README replacement. The useful abstraction is **incremental authority refresh**, not the specific HTML table.

Adopt:
- persistent source cache and overlap-window incremental refresh where GitHub APIs permit it;
- full rebuild/seed mode as an explicit recovery path;
- retry/backoff around transient GraphQL failures;
- marker-local mutation rather than treating the README as an opaque generated file.

Do not copy:
- the visual layout verbatim;
- repository mirroring that has no profile use case.

### Tw93 — compact live facts

The builder keeps the top fold short, patches independent marker blocks, merges multiple feeds, sanitizes/truncates titles, and preserves current values as a fallback if an upstream request fails.

Adopt:
- stale-but-authoritative fallback for non-critical public sources;
- compact live facts rather than another statistics card;
- source-specific normalization before composition.

### Orhun — narrative metrics

Large volumes of GitHub activity are summarized as readable facts rather than duplicated across several charts. Current work is categorized by semantic role.

Adopt:
- prefer factual sentences/tables when a chart adds no new relationship;
- reserve visualization for topology, distribution, chronology, comparison, or motion.

### lowlighter/metrics — plugin/template architecture

The project separates the metrics engine, source plugins, GraphQL queries, templates, styles, and execution surfaces. Web and Action modes share one engine. Rendering and data gathering are independent. Dynamic SVG sizing is verified in a browser instead of being guessed by formulas.

Adopt:
- explicit source/model/presenter/composition boundaries;
- visual templates consume normalized facts, never fetch directly;
- one composition authority shared by generator and validator;
- eventually add rendered-SVG geometry checks for surfaces whose height can vary.

Do not copy:
- plugin breadth for its own sake;
- external-service scraping when GitHub-native facts suffice.

### GitCard Studio — domain/use-case/presenter split

Its clean separation of domain entities, use cases, GitHub repositories, caches, and SVG presenters is directly relevant to the current monolithic profile generator.

Adopt:
- normalize profile facts before rendering;
- presenter-per-surface rather than API calls inside presenters;
- cache/fallback policy belongs beside source acquisition, not inside visual code.

### GitHub Readme Stats / Summary Cards — fetcher/card separation

The durable lesson is parameterized card renderers and separation between fetchers and visual components. The cards themselves would duplicate information already represented more richly here.

Adopt:
- reusable render primitives and explicit input contracts.

Reject:
- embedding generic remote cards;
- rank/tier scores that compress heterogeneous evidence into an opaque number.

### Platane/snk — deterministic data animation

Contribution cells are transformed into an animation with deterministic semantics; dark/light assets are first-class outputs.

Adopt:
- animation should be derived from source data and reproducible;
- generated assets are artifacts, not live remote dependencies.

### GitHub Gravity — simulate first, serialize motion second

The implementation fetches contribution facts, runs a Rapier2D simulation, records sampled trajectories, then serializes those trajectories into SVG `animateTransform` values. Physics is computed at generation time, so the README asset remains a static, portable SVG.

Adopt:
- expensive/complex motion can be precomputed at build time;
- trajectory sampling is an explicit size/performance control;
- animation runtime should not contain unnecessary computation.

Do not copy:
- its third-party contribution-calendar dependency; first-party GraphQL remains preferable here.

### git-bonsai — normalized metrics → DNA → structure → render → animation

This is the strongest data-art architecture reviewed. It:
1. walks contribution history year-by-year;
2. normalizes raw data into stable metrics such as streaks, gaps, weekly variance, burstiness, language epochs, repository concentration, and flagship count;
3. derives a deterministic visual DNA from those metrics;
4. uses username-seeded PRNG streams;
5. draws every random value in a fixed order so style branches cannot reshuffle the whole visual;
6. separates skeleton generation, foliage, shading, rasterization, and animation;
7. keeps per-frame randomness coherent by recreating stable seeded streams;
8. maps concrete facts to visible morphology: account age to trunk size, activity to density, gaps to deadwood, repo concentration to tree style, 52-week contributions to soil.

Adopt:
- introduce a profile **motion/visual DNA** layer between facts and renderers;
- seed personality with stable identity + surface ID, not the global snapshot hash;
- use metrics to modulate bounded parameters while stable seeds preserve continuity;
- keep random draws/order deterministic;
- prefer semantic mappings (e.g. collaboration intensity → stream velocity) over arbitrary motion;
- compute derived temporal signals once in the normalized model.

Do not copy:
- bonsai aesthetics. The target language remains cosmic/editorial.

## Findings for this repository

The visual authority is already separated in `profile-visual-contracts.mjs`, but composition authority was duplicated:
- top-level headings and information ownership lived only in the validator;
- desktop/mobile generated surface lists lived separately in updater and validator;
- mobile README requirements were another hard-coded list;
- README marker order was manually repeated for English and Chinese;
- the 26-surface budget was a magic number in validation.

This creates contract drift risk as the profile expands.

The first refactor therefore introduces `profile-composition-contracts.mjs` as the shared information-architecture authority. Both generation and validation consume the same domain order, ownership, surface inventory, marker order, mobile inventory, and budget.

## Next architectural extraction

The next safe extractions should proceed in this order:

1. **Source adapters** — GitHub REST, GitHub GraphQL, ORCID, and HTML-only achievement discovery with retry/freshness/fallback policy.
2. **Normalized fact model** — identity, repositories, research outputs, collaborations, contributions, releases, achievements, longitudinal histories.
3. **Derived signal model** — concentration, entropy/diversity, temporal burstiness, momentum, continuity, collaboration breadth, research-system coupling.
4. **Visual DNA / motion DNA** — stable seed + bounded data-derived parameters per domain.
5. **Presenters** — one renderer module per top-level surface/detail family.
6. **Composition** — README ordering/ownership and marker patching.
7. **Validation** — contracts and rendered output checks, with no duplicated inventories.

The governing constraint is continuity: data changes should evolve the same visual world rather than regenerate an unrelated one.


## Additional source findings

### GitHub Profile 3D Contrib — explicit projection and heavy-tail scaling

The contribution renderer first normalizes GraphQL data into a compact `UserInfo`, then applies a fixed 30-degree isometric projection. Contribution bar height is compressed with `log10(count / 20 + 1)` before geometry is generated, so a single extreme day cannot dominate the whole field.

Adopt:
- scale transforms are part of the visual contract, not incidental arithmetic inside individual renderers;
- heavy-tailed GitHub values should use logarithmic/saturating transforms before geometry;
- data aggregation and projection/rendering remain separate stages.

### Waka Readme Stats — asynchronous source manager and query cache

Its download manager starts independent static requests concurrently, hashes dynamic GraphQL query arguments into cache keys, paginates centrally, and retries transient 403/429/502/503/504 responses. Formatting/localization lives outside acquisition.

Adopt:
- source acquisition should have a per-authority cache and retry policy;
- dynamic cache keys must include structured parameters;
- pagination belongs in the source adapter, not the presenter;
- localization belongs after facts are normalized.

### Blog Post Workflow — partial-source tolerance

Multiple feeds are executed concurrently with `Promise.allSettled`; successful feeds can still contribute when another source fails. Posts are normalized, deduplicated, sanitized, sorted, truncated, then marker-patched. Commits occur only when README content changes.

Adopt:
- non-critical external authorities may degrade independently;
- partial source success should be explicit rather than replacing the entire model with empties;
- mutation remains marker-scoped and change-detected.

### GitHub Readme Streak Stats — structured cache keys

The cache key is SHA-256 over a structured JSON object containing the user and sorted options, avoiding collisions from naive string concatenation. Cache freshness is separately enforced.

Adopt:
- persistent cache identity is a structured request signature;
- cache freshness and cache identity are separate concepts.

### GitHub Readme Activity Graph — bounded render parameters

Date windows and visual parameters are validated/clamped before rendering; successful SVGs are cacheable while failure SVGs use no-store semantics.

Adopt:
- parameter bounds are part of the rendering contract;
- cache policy should distinguish authoritative output from error/fallback output.

## Second refactor: scale semantics and motion DNA

The profile now centralizes heavy-tail scale helpers in `profile-scale-contracts.mjs` and stable data-derived motion in `profile-motion-dna.mjs`.

The motion model deliberately does not seed from `snapshotHash`. Stable personality comes from `identity + domain + channel`, while live facts only modulate bounded amplitude/speed. This preserves continuity while allowing the same cosmic world to respond to research breadth, language diversity, repository concentration/activity, collaboration breadth/intensity, contribution burstiness/momentum, continuity, and star momentum.

Initial integration is conservative:
- contribution heatmap and sparkline share the central logarithmic scale;
- editorial starfield drift and duration consume domain motion DNA;
- Research nebula translation amplitude/duration consume the same DNA while retaining clearly visible movement;
- the historical v24/v28 Event Horizon geometry is untouched.


## Third study pass: profile as edited narrative, not a card catalog

### Nate Moore / Jhey — one signature object can carry identity

The strongest profiles often do not maximize component count. A concise narrative plus one memorable live or animated object creates stronger recall than many equivalent cards.

Adopt:
- keep Hero and Galaxy as signature surfaces;
- make their motion respond to live data so the memorable object is also factual;
- subordinate deep diagnostic views behind progressive disclosure.

### gitglance — animation must degrade into a complete static composition

A strong SVG is still legible when animation is disabled. Motion adds hierarchy and life but cannot be required to decode the data.

Adopt:
- every animated mark has a meaningful static starting state;
- no critical label or relationship is only revealed through motion;
- reduced-motion remains a first-class validation contract.

### github-candles — a new view must introduce a new semantic axis

Its contribution chart is interesting because it reframes activity as change over time rather than drawing another heatmap.

Adopt:
- reject a new surface when it only restyles facts already visible elsewhere;
- prioritize new axes: lifecycle, temporal evolution, relation topology, composition, momentum, or provenance.

### snake-and-commits — algorithmic motion beats decorative motion

The visual is memorable because the path is computed from the contribution field. The animation has a data-dependent problem to solve.

Adopt:
- prefer motion paths or morphology produced from profile facts;
- continue migrating fixed decorative animation toward bounded Motion DNA or precomputed factual trajectories.

## v41 visual/product consequences

The profile now treats first-pass attention as a budget, not just SVG count.

- Hero and Galaxy join the Motion DNA model so the two signature cosmic surfaces respond to current activity while preserving stable identity-seeded personality.
- Systems changes from a description-heavy constellation card grid into a **system lifecycle ledger**: creation, latest public push, language, stars/forks, and recency are comparable on one time scale.
- Long View changes from four abstract counters into a **portfolio timefield**: repository lifetimes are shown directly from creation to latest public push, with language color and recent-edge beacons.
- Deep detail surfaces remain available but selected secondary disclosures default closed. This keeps the page information-complete without making the first reading pass visually flat or exhausting.
- Mobile navigation now exposes all seven information domains instead of silently truncating the last one.


## v42 generated-asset QA

Contract validation was not treated as visual QA. The generated v41 SVGs were inspected after materialization.

Two product-level issues were found from the actual output structure:
- the selected Systems set currently contains three repositories, so a fixed 3×2 canvas left an empty second row;
- after removing Observatory-owned star/fork facts from Systems, its explanatory subtitle still described the beacon as public traction.

v42 therefore makes the Systems canvas height depend on the selected-system row count on both desktop and mobile, and defines the beacon correctly: size follows active lifetime while pulse indicates recent activity.

Long View also drops per-repository star labels. Its job is now strictly temporal/language evolution; impact remains owned by Observatory. This is the same anti-duplication rule applied at the visual layer, not only in README prose.


## First-pass attention budget

The README now distinguishes total information capacity from default visible attention.

A surface may remain generated, linkable, and fully validated without competing for the first reading pass. Contribution telemetry therefore moves under the existing Contribution analysis disclosure. The Open Source default path keeps two complementary signals visible: public-collaboration structure and one memorable algorithmic contribution object.

The composition contract now caps visible-by-default `<picture>` surfaces separately from the total surface budget. This is intended to prevent future feature work from slowly turning progressive disclosure back into a fully expanded wall.


## v43: adaptive view-model selection and generated disclosure state

The remaining pseudo-hardcoding was not project names; it was repeated `slice(0, N)` decisions scattered across acquisition and presentation.

v43 introduces `profile-selection-policy.mjs`. Canonical facts stay complete, while visible subsets are derived through a deterministic adaptive view-model:
- repositories, languages, research signals, collaboration repositories, PRs, and releases are selected by cumulative weighted coverage;
- target coverage rises with Shannon entropy, so concentrated datasets stay concise while diverse datasets retain more representatives;
- the representative floor scales with the square root of source cardinality;
- Long View uses temporal quantiles, preserving the full historical span instead of merely taking the first few repositories;
- selection diagnostics and exact visible identities are serialized under `profile-data.json → visualModel.selection`.

Numeric maxima now live only in `PROFILE_VIEW_CAPACITY` as canvas-safety constraints. They describe render capacity rather than project importance and do not need updates when repositories, languages, topics, releases, or collaborators change.

Progressive disclosure is generated too. `PROFILE_DISCLOSURE_POLICY` is the single authority for default-open/default-closed panels; both updater and validator consume it, and every refresh rewrites the README state automatically.
