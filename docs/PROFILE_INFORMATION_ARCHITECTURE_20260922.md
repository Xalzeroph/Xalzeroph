# Profile Information Architecture — 2026-09-22

> 2026-12-04: historical design record. The production reading order is now defined by `scripts/profile-sections.mjs` (Works, Contributions, Impact, Evolution, About). `PROFILE_CARD_GEOMETRY` in `scripts/profile-visual-contracts.mjs` defines two equal columns for repositories, Hub resources and contributor portfolios; papers and long records are full-width. Independent destinations remain native anchors inside the owning card. An odd card is centered at half width. Metadata never changes the card span. Native GitHub tables do not guarantee column stacking; responsive picture sources preserve artwork. Hero, Blender assets, animations and full-width data panels remain independent of card geometry. The original text below records the September implementation.

Scope: GitHub Profile only. This document is the semantic-ownership authority behind the v51 reading flow.

## Design objective

The profile is a portfolio, not a dashboard collection.

The governing rules are:

1. **One fact family, one semantic owner.**
2. **Multiple visual projections are allowed inside the same owner.**
3. **Cross-domain references may repeat names/relationships, not metrics.**
4. **Top-level domains are organized by reader intent, not by renderer implementation.**
5. **A visual surface may keep its own motion/visual grammar while belonging to another information domain.**
6. **Live state is shown once. Identity is shown once. Evidence expands progressively.**

This separates two concepts that were previously conflated:

- **visual grammar** — how a surface looks and moves;
- **information ownership** — why the reader is seeing the information.

For example, the Systems constellation and Archive timefield remain visually distinct, but both are owned by **Portfolio**.

## Canonical reading order

### Intro — Identity + current state

Owned information:
- identity links;
- social destinations;
- GitHub achievement badges;
- X / ZERO / ALEPH name identity;
- the single current-state ledger: Building / Shipping / Contributing;
- generated navigation.

Explicitly excluded:
- duplicate ticker;
- duplicate live console;
- repository metrics;
- activity telemetry.

The website is identity, not a NOW lane.

### 1. Portfolio

Question answered: **What has been built?**

Owned surfaces:
- portfolio-only Galaxy;
- Systems map;
- selected project notes;
- complete public-source repository index;
- portfolio lifecycle timefield / archive bridge.

The former Systems and Long View top-level domains are consolidated here because both describe the same object set — repositories/projects — at different scales.

Allowed facts inside Portfolio:
- repository/project identity;
- project description and license;
- creation → present tenure.

Technology/language facts are owned by Research & Technology, even when they originate from repositories.

Disallowed:
- stars/forks as Galaxy encoding;
- activity dates as Galaxy encoding;
- research-signal scores;
- contribution totals;
- external-collaboration metrics.

### 2. Research & Technology

Question answered: **What is being explored and what technical capability supports it?**

Owned surfaces:
- Research Atlas;
- capability field;
- weighted signal mosaic;
- research topology;
- public ORCID outputs when available;
- recent writing when an RSS/Atom feed is discoverable.

The module may reference repository names to explain research relationships, but repository lifecycle/adoption/activity facts remain elsewhere.

### 3. Open Source Collaboration

Question answered: **Where is there meaningful work in other projects?**

Owned surfaces:
- external collaboration alluvial field;
- external contributor portfolio;
- recent public PR evidence.

This domain is strictly external collaboration. Personal contribution-calendar telemetry does not belong here.

### 4. Activity

Question answered: **What is the temporal shape of the work?**

Owned surfaces:
- recent push/release chronology;
- live GitHub contribution snake;
- contribution telemetry;
- isometric contribution depth;
- contribution terrain;
- current-vs-previous-window trajectory;
- cadence raster;
- compact activity evidence.

These are different projections of the same temporal/activity fact family, so keeping them together is intentional rather than duplicate information.

### 5. Public Adoption

Question answered: **What public adoption/evidence has accumulated around the portfolio?**

Owned surfaces:
- repository observatory;
- repository metrics;
- star history;
- objective milestones.

Achievements are not Public Adoption: they are GitHub identity signals and therefore live in the intro.

The profile updater workflow badge is not Public Adoption either. It is page infrastructure and belongs in the footer/meta layer.

## Ownership matrix

| Fact family | Owner | Other domains may show |
| --- | --- | --- |
| Identity destinations | Intro | nothing |
| GitHub achievements | Intro | nothing |
| Name semantics | Intro | nothing |
| Current Building / Shipping / Contributing | Intro / Current Signal | repository names only when needed for context |
| Repository/project identity | Portfolio | repository name as a relationship label |
| Repository description / license | Portfolio | project name as a relationship label only |
| Language / code stack / technical capability | Research & Technology | repository name only when explaining a research relationship |
| Repository lifecycle | Portfolio | repository name only |
| Research signals / topology / capabilities | Research & Technology | related repository names only |
| Publications / writing | Research & Technology | nothing |
| External project contribution evidence | Open Source Collaboration | project name in Current Signal |
| Contribution calendar / cadence / trajectory | Activity | nothing |
| Recent push/release chronology | Activity | Current Signal may expose only the single current pointer |
| Stars / forks / adoption / milestones | Public Adoption | no numeric repetition in Portfolio Galaxy |
| Profile-generation health | Footer/meta | nothing |

## Consolidations

- Galaxy Portfolio + Systems + Long View → **Portfolio**.
- contribution snake/telemetry/depth/terrain/trajectory move from Open Source → **Activity**.
- achievements move from Observatory → **Intro / Identity**.
- name geometry moves from Activity → **Intro / Identity**.
- updater workflow state moves from Observatory → **Footer/meta**.
- ticker and live console leave the README reading flow because Current Signal is authoritative.

## Galaxy contract

The Galaxy is now a **portfolio-only** visualization.

It may encode:
- adaptively selected project/repository identity;
- selected vs supporting compositional role;
- stable compositional project accent with no technical meaning.

It must not encode:
- research scores;
- language names, language shares, or code-stack facts;
- star/fork magnitude;
- contribution totals;
- activity recency;
- collaboration counts.

The four spiral arms remain as artistic/compositional project orbits, not four unrelated information domains.

## Missing-module audit

No new unconditional top-level module is justified.

Existing latent dimensions already have owners:
- publications → Research & Technology;
- writing → Research & Technology, rendered only when discovered;
- achievements → Identity;
- social links → Identity;
- historical archive → Portfolio;
- collaboration → Open Source Collaboration;
- activity → Activity;
- adoption → Public Adoption.

A separate Writing, Publications, Tech Stack, Achievements, Stats, Now, Archive, or Contact top-level module would fragment an already-owned information family.

The one legitimate optional future surface is writing, and it is already implemented as standards-based RSS/Atom autodiscovery with zero empty-state module.

## Progressive disclosure

Default visible:
- identity;
- achievements;
- Current Signal;
- navigation;
- primary surface for each of the five domains;
- Systems map;
- contribution snake;
- external contributor portfolio when evidence exists.

Collapsed evidence:
- name semantics;
- selected project notes;
- full repository catalog;
- portfolio timeline;
- research mosaic/topology;
- contribution analysis;
- cadence raster;
- recent collaboration evidence;
- activity evidence;
- repository analytics.

This keeps first-pass reading editorial while preserving the unusually deep evidence layer.

## Code-level enforcement

The architecture is not a prose convention.

- profile-composition-contracts.mjs defines top-level order, required owned surfaces, disclosure policy and cross-domain reference policy.
- profile-visual-contracts.mjs separates visual/motion domain from semantic owner.
- validate-profile.mjs rejects legacy top-level domains, misplaced contribution surfaces, duplicate ticker/console rendering, cross-domain surface leakage, Portfolio activity/technology leakage, Public Adoption activity/portfolio-size leakage, and a Galaxy that reintroduces research/stack/adoption metrics.
- the first-pass visual budget is 12 surfaces and the total content-surface budget is 24, keeping one deliberate expansion slot above the current 11 / 23 generated state.
- the profile generator remains data-driven; there are no manual repository allowlists.

## Result

The intended reading narrative is:

**Identity → Current state → Portfolio → Research & Technology → Open Source Collaboration → Activity → Public Adoption → Footer/meta**

The page can remain visually rich because visual diversity is now contained inside coherent semantic owners rather than being expressed as more top-level modules.
