# Incremental compiler

## Planning and identity

`src/cli/plan.mjs` compares the committed source tree and module dependency
closures with `data/profile/build-inputs.json`, the receipt from the last
successful publication. It identifies acquisition, platform and render
changes separately. A trigger requests reconciliation; it is not the
authority for which source changes must be processed.

`src/compiler/dependency-graph.ts` parses local imports, exports, dynamic
imports and supported local resource references. Each closure maintains
its own visited set, while concurrent closures can share promises for
module analysis. Cycles terminate at the closure's visited set rather
than by waiting on a recursive promise.

## Recipes and execution

`render-plan.mjs` registers named recipes parameterized by semantic input
fingerprints, language, device and theme. The artifact store uses the
recipe name, input and renderer signature to decide whether the existing
file is reusable. Preparation occurs only for pending recipes.

The store shares source hashes and raster delivery preparation. Its
workers process the pending queue; content-addressed writes share one
in-flight task per filename. Output comparison streams the previous file
rather than retaining a second complete byte buffer. Changed generated
files are written beside their destination and renamed only after the
write succeeds. Immutable products use the same publication primitive.
The bounded I/O executor stops admitting work after a failure and drains
already active operations before propagating the original error.

`svg-delivery.mjs` resolves selected image variants, scopes SVG identifiers,
embeds raster textures and rewrites the final public references. It keeps
animated documents independent where their browser clocks must remain
independent, and merges eligible static images without changing their
viewports. The artifact store owns source descriptors and all delivery receipts.
An unchanged source retains its measured geometry, grouping eligibility
and texture identities without repeating XML inspection. Static sheets
and animated documents share the same receipt mechanism; a delivery
hit retains the materialized document, its texture dependencies and
exact measured metadata without rebuilding or reading the final SVG. Only current receipts are retained;
obsolete delivery documents follow normal artifact pruning. SVG delivery
and the visual inventory share a single document inspection. Work and
visual metadata are stored with the delivery receipt, and the inventory
consumes the already measured values and authored pages rather than
reopening materialized documents.

## State boundaries

- `render-cache.json`: recipe fingerprints within `data/profile/`.
- `delivery-cache.json`: source-program identities and materialized delivery metadata.
- `build-inputs.json`: published stage input identities.
- `assets/atelier/`: materialized visual products and raster encodings.
- `.cache/`: disposable local and CI acceleration caches.

A cache is an acceleration mechanism, not the public source of truth.
The generated Git tree becomes authoritative only after publication.

Source dependency traversal distinguishes authored local resources from
mutable runtime snapshots and generated receipts. The latter are consumed
by recipe data fingerprints, not included as source code. Acquisition and
platform enrichment have independent invalidation and force decisions.
