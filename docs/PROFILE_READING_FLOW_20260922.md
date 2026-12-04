# Profile reading flow — 2026-09-22

> 2026-12-04: historical design record. Production reading order is defined by `scripts/profile-sections.mjs`. Compact single-column native resource entries have an independent native border and own all title, description, metadata, status and action links. Chapter and group scopes use native quotation boundaries and chapter-colored geometric rails; actual data tables have semantic columns and shared status/data-bar assets. Inline artwork shares `PROFILE_NATIVE_LAYOUT` line boxes; no subscript status labels, whole-card links, or detached action rails. No arbitrary CSS is assumed. Hero, Blender geometry, full-width data panels and native action destinations are retained. The original text below records the September implementation.

Scope: GitHub Profile only. The personal website is paused at the user's request.

## Source inspection

Read source, rather than relying only on profile screenshots:

- [DenverCoder1 README](https://github.com/DenverCoder1/DenverCoder1/blob/main/README.md): linked badges, section hierarchy, and progressive disclosure. Keep useful destinations accessible; do not import its palette or widget density.
- [antfu README](https://github.com/antfu/antfu/blob/main/README.md): a compact navigation surface. The identity links already cover these destinations; repeating them as additional modules adds noise.
- [simonw build_readme.py](https://github.com/simonw/simonw/blob/main/build_readme.py): marker-based generation, live release/writing inputs, bounded retries. Our existing canonical model and hash updater already cover these mechanisms; no parallel updater was introduced.
- [Galaxy reference](https://github.com/alvarosabu/threejs-galaxy-generator): inspected `src/App.vue` and `src/shaders/galaxy/vertex.glsl`, including radial particle distribution, branch offsets, and differential rotation. This is an art/motion reference, not code copied into the GitHub Profile. GitHub imagery retains self-contained SVGs and existing wave transitions.

## Changes

- NOW uses one compact label/content row per available canonical lane. Removing the large rowspan prevents a single Building item leaving most of its column empty, and gives long contribution links more horizontal room.
- Repository details use a single reading column. Each selected repository keeps its link, language/license facts, and a longer description; no filler cells or narrow three-column text blocks.
- Contributor evidence uses one full-width project row, including when only one project is selected. Short public-facing copy explains the evidence; ranking implementation remains in source documentation.
- Both English and Chinese are generated from the same production functions and committed canonical snapshot.
- Validators check exact canonical lane URLs, row/cardinality correspondence, selection membership, and absence of spanning/filler cells.

## Preserved

Existing automatic selection, GitHub/ORCID facts, hourly hash checks, official achievement artwork, local link pills, mobile SVG variants, deep-space visual grammar, reduced-motion behavior, and wave transitions.

## Validation

Local profile validator: two READMEs, 112 SVG assets, 13 generated markers per README passed. Full live refresh still runs in authenticated GitHub Actions; local snapshot rendering does not pretend to be a fresh API collection.
