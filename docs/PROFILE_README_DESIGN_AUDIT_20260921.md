# GitHub Profile README Design Audit — 2026-09-21

This document records design patterns worth absorbing into the Xalzeroph profile without turning the README into a pile of third-party widgets.

## Design objective

The target is not “maximum number of cards.” The target is a GitHub-native research/developer dashboard with:

- live data rather than manual claims;
- self-hosted SVG rather than fragile external render services;
- one visual system across light/dark and English/Chinese;
- useful motion that communicates state;
- strong hierarchy despite a large information surface;
- automatic regeneration only when source state changes.

## Profiles and pattern families reviewed

### BEPb

Useful pattern coverage:

- animated identity/header;
- typing/status surface;
- structured skills matrix;
- contribution animation;
- 3D contribution history;
- stats and language panels;
- milestones/trophies;
- topology/diagram content;
- external platform achievements;
- contact/footer surfaces.

Absorption:

- skills → data-derived Capability Index;
- contribution animation / 3D history → Contribution Rhythm + Terrain;
- trophies → objective Milestones;
- topology / diagrams → Research Topology;
- typing/status → Live Console;
- broad coverage remains, but all repeated external cards are replaced by native generated SVG.

Not absorbed literally:

- visitor counters;
- external trophy/streak/stats services;
- badge walls;
- duplicated contribution visualizations.

### DenverCoder1

Useful patterns:

- clear separation between owned open-source projects and external projects contributed to;
- long-profile hierarchy using collapsible secondary sections;
- compact visual grouping of project cards;
- media/activity blocks separated from core identity.

Absorption:

- owned systems remain Selected Systems;
- external contribution history becomes Open-source Footprint;
- long secondary information should remain compressible instead of crowding identity.

### lowlighter

Useful patterns:

- profile behaves as one dashboard rather than a sequence of unrelated Markdown widgets;
- multiple data surfaces share one visual system;
- dense two-column information can still read coherently when dimensions are controlled.

Absorption:

- all profile modules share one palette, typography, brand mark, and generator;
- future additions must be components of the same dashboard grammar, not isolated services.

### Platane

Useful pattern:

- one strong GitHub-native contribution animation can create more identity than many small cards.

Absorption:

- prefer high-information self-hosted motion;
- Contribution Terrain remains the strong contribution-motion surface rather than adding another snake clone.

### tw93

Useful patterns:

- extremely compact current-state introduction;
- live totals embedded naturally into prose;
- Latest Releases and Recent Posts presented as a dense two-column ledger;
- strong signal-to-noise ratio.

Absorption:

- Activity becomes a compact Work stream / Release stream ledger;
- repository descriptions are removed from the live ledger because Selected Systems already owns descriptive prose.

### anuraghazra

Useful patterns:

- very short identity statement;
- clear About → skills → stats → top repositories hierarchy;
- featured repositories are explicit rather than every repository being presented equally.

Absorption:

- homepage/profile remain curated;
- ranking selects a small number of systems;
- full archive remains separate.

### blackcater

Useful patterns:

- recent writing and recent releases are first-class activity;
- marker-delimited generated blocks allow automated content refresh.

Absorption:

- profile generator continues to use marker-bounded dynamic blocks;
- release stream stays first-class;
- writing can be promoted later when the structured writing registry is non-empty.

### mithun50 / recent self-hosted SVG profiles

Useful patterns:

- terminal / ASCII / neofetch identity;
- animated self-hosted SVG;
- contribution and analytical modules refreshed by Actions;
- deeper stats hidden behind secondary structure.

Absorption:

- terminal identity becomes Live Console, but without a portrait or decorative ASCII;
- all motion stays self-hosted;
- no dependency on capsule renderers, stats hosts, trophy hosts, or skill-icon services.

## Current Xalzeroph module mapping

| External pattern family | Xalzeroph native interpretation | Data authority |
| --- | --- | --- |
| Hero banner | Profile Header | local SVG source |
| Typing/status | Ticker + Live Console | live GitHub snapshot |
| Skill badges | Capability Index | language bytes + research signals |
| Top repos | Selected Systems | live ranking |
| Projects contributed to | Open-source Footprint | GitHub contribution collection |
| GitHub stats | Open-source Pulse | live repository metadata |
| Contribution heatmap | Contribution Rhythm | GitHub contribution calendar |
| 3D contribution graph | Contribution Terrain | GitHub contribution calendar |
| Streak cards | Rhythm statistics | contribution calendar |
| Trophy cards | Objective Milestones | measured thresholds |
| Topic diagrams | Research Map + Topology | inferred research signals |
| Latest activity | Work stream / Release stream | pushes + releases |
| Footer animation | Editorial motion rail | generated SVG |

## New modules from this audit

### Open-source Footprint / 09

Purpose: separate “what I own” from “where I contribute.”

Source:

- public commit contributions by repository;
- public pull-request contributions by repository;
- public pull-request review contributions by repository;
- last 365 days.

Rules:

- private repositories are excluded;
- repositories owned by Xalzeroph are excluded;
- ranking is contribution-count first;
- the snapshot hash includes these values, so changes regenerate the profile automatically.

### Live Console / 10

Purpose: absorb terminal/typing/neofetch energy without adding a decorative external widget.

Shows:

- source repository count / stars / 30-day activity;
- current signal repositories;
- contribution rhythm;
- X → 0 → ∞ identity route.

Motion:

- self-hosted SVG clip-path reveal;
- cursor blink;
- light/dark and English/Chinese variants.

## Explicit non-goals

Do not add:

- visitor counters;
- external GitHub stats services;
- external streak services;
- external trophy services;
- skill/badge walls;
- duplicated snake/3D/heatmap visualizations;
- hard-coded repository lists;
- hard-coded activity counts;
- decorative animations that do not encode information.

## Next absorption candidates

1. A generated external-contribution chronology with verifiable recent PR links when that information can be obtained without a second authority.
2. A compact publication/writing stream once structured writing data is non-empty.
3. A two-column “dashboard fold” only if module typography remains readable on GitHub mobile.
4. Year-over-year trajectory once at least two complete contribution windows are available from an authoritative stored history.
5. A generated open-source release cadence visualization when release history is dense enough to be informative.

The governing rule remains: every new module must add a distinct question the profile can answer. If an existing module already answers it, improve that module instead of adding another card.
