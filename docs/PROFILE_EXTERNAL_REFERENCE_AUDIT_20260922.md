# External Profile Reference Audit — 2026-09-22

## Purpose

This audit studies high-signal GitHub profiles as information-architecture and maintenance references. It does **not** copy their visual style, assets, wording, project structure, or third-party widgets. The profile keeps its existing restrained black/white + observational deep-space art direction and GitHub-native/data-driven generation model.

## Reference set

- `tw93/tw93` — extremely compact identity, live GitHub totals, recent releases, recent writing; RSS/API-driven updater.
- `rednafi/rednafi` — almost entirely identity + recent writing; demonstrates editorial restraint.
- `simonw/simonw` — current focus + recent releases + blog + TIL, regenerated hourly; strong example of “what I am thinking/shipping now”.
- `orhun/orhun` — compact lifetime GitHub identity, maintainer/current-project emphasis, lifetime statistics.
- `antfu/antfu` — tiny README used as a navigation surface to me/blog/projects/talks/podcasts/photos/sponsors rather than duplicating the full personal site.
- `gautamkrishnar/gautamkrishnar` — explicit open-source story, community/maintainer identity, awards/achievements and automated writing feed.
- `anuraghazra/anuraghazra` — focused “about + top repositories” hierarchy.
- `DenverCoder1/DenverCoder1`, `lowlighter/lowlighter`, `BEPb/BEPb` — useful animation/widget references, but intentionally not copied because their card/widget density conflicts with this profile’s editorial-cosmic direction.
- `halfrost/halfrost` — research interests and intellectual identity are clearer than raw activity statistics.
- `jaywcjlove/jaywcjlove` — broad product/catalog coverage; useful as a completeness reference, not as a density target.

## What the current profile already covers unusually well

The current generated profile already has strong coverage of:

- identity and current-state lanes;
- research signals and research/system topology;
- selected systems and complete public repository catalog;
- 365-day contribution telemetry, 3D depth, terrain and trajectory;
- releases and activity chronology;
- external contributor portfolio;
- official GitHub achievements;
- repository observatory, star history and milestones;
- long-view archive bridge;
- bilingual output, mobile-specific compositions, reduced-motion support;
- fully data-driven generation, validation, hash-based refresh and local SVG assets.

Adding more independent top-level domains would now reduce clarity more than it improves completeness.

## Real gaps found

### 1. Lifetime identity was underrepresented

The profile is excellent at recent state (30d/365d) but weak at compact account-lifetime context. The safe canonical fact is GitHub account creation time. This is now derived from GitHub `created_at` and incorporated into Hero live context rather than creating another statistics panel.

Raw all-time PR totals are **not** promoted as a prestige metric because they can be dominated by high-volume collaboration/test repositories and are less semantically meaningful than project-level external contribution evidence.

### 2. Open-source hero and contributor intelligence were disconnected

The canonical contributor portfolio already identifies high-signal external projects using merged-PR evidence plus public adoption signals, but the Open Source alluvial hero still ranked 365-day collaboration purely by event count. That let high-frequency low-impact repositories dominate the main visual.

The new policy propagates contributor-project impact into the collaboration selection score. Raw activity remains canonical and available in evidence views; the first-pass visual becomes representative rather than volume-dominated.

### 3. “NOW / CONTRIBUTING” favored recency over meaning

The previous current-state lane used the most recent selected collaboration PR, which could surface a repetitive low-signal repository. The new policy first looks for a recent PR in the selected high-signal contributor portfolio, then falls back to the selected project’s latest merged PR, and only then falls back to raw recent collaboration.

### 4. Progressive disclosure existed as a contract but was not actually enforced

Every `<details>` block was forcibly rewritten to `open`, making the README read like a full dashboard rather than an editorial portfolio.

The policy is now intentional:

**Open by default**
- Capability field
- Research outputs, when present
- Repository details
- External contributor portfolio
- Achievement wall

**Collapsed by default**
- Signal mosaic
- Topology view
- Full repository catalog
- Contribution analysis
- Recent collaboration evidence
- Observatory analytics
- Cadence raster
- Live console
- Activity evidence
- Name etymology

Nothing is removed. Secondary evidence remains one click away.

### 5. Motion needed choreography, not more animation

The profile already has more animation grammar than most reference profiles. The weakness was synchronization: independent SVGs often entered at animation time zero, making the page feel mechanically “all moving at once”.

A global motion choreography contract now assigns stable negative phase offsets to indefinite animations that do not already specify their own `begin`. The phase is deterministic from profile identity + surface + animation index.

Properties:
- no random runtime jitter;
- same facts produce stable choreography;
- explicit artist-authored `begin` values are preserved;
- reduced-motion behavior remains unchanged;
- animation counts do not increase;
- each surface appears already “in orbit” instead of visibly starting.

## Writing / articles decision

Writing is a genuine missing human-output dimension in many developer profiles. However, no feed URL should be hard-coded merely to fill a module.

Future rule:

1. start from the canonical profile website;
2. discover RSS/Atom via HTML `<link rel="alternate">`;
3. normalize the feed into canonical writing facts;
4. render a compact “recent writing” surface only when live entries exist;
5. keep the surface absent when no discoverable feed exists.

At the time of this audit, the profile website does not expose a clearly discoverable feed in the repository/site surface, so no empty writing module is added.

## Explicitly rejected patterns

- more third-party stats cards;
- visitor counters;
- decorative skill icon walls;
- manually curated “years of experience” claims;
- hard-coded project/contributor allowlists;
- hard-coded blog feed paths;
- separate top-level sections for every social/content type;
- more simultaneous animation purely for spectacle;
- copying another creator’s palette/layout/branding.

## Resulting direction

The profile should feel less like a collection of impressive widgets and more like a single authored instrument:

**identity → current state → research → systems → meaningful open-source impact → measured observatory → activity → archive**

The cosmic language remains. The change is hierarchy: stronger primary signals, quieter evidence, and asynchronous motion.
