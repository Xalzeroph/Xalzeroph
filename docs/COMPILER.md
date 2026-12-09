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
fingerprints and actual display dependencies. A source receipt contains
a computation key, its physical content digest and, for localized
producers, the exact message reads observed during rendering. Translation
changes invalidate only recipes that consume the changed messages.
Preparation occurs only for pending recipes.

Logical source addresses do not own files. The artifact store retains one
immutable SVG per SHA-256 digest; all equivalent recipes point to that
product. GitHub delivery and Hub identity projections resolve these
addresses before publication. The geometry planner consumes the physical
habitat contract rather than artwork text, paint or filename. Shared
memory, native behavior repertoire and geometry-dependent route costs
are prepared once per build; different feasible physical domains still
receive the appropriate motion projection.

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

- `render-cache.json`: logical recipe identities, message reads and physical source digests.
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

## Resource scheduling and measured replay

The production build driver (`pnpm run profile:build --blender PATH`)
uses the existing acquisition, native asset and rendering commands. Native
asset preparation, source checks and data acquisition are independent DAG
nodes; enrichment depends on acquisition. CPU admission is shared with
cooperative nested wardrobe work, and source raster working sets participate
in memory admission. The renderer's adaptive decisions stay ordered while
independent codec branches use idle slots. Local workspaces reuse their
existing environments and caches. A dedicated trusted host is required for
a continuously running service; no personal self-hosted runner is attached
to the public repository by this configuration.

The `--replay` flag measures a second fresh-process composition with the
same incoming world and warm assets. CI source-change builds report this
measurement; manual `cold-warm` dispatches additionally skip restored
compiler caches and remove compiler receipts in the disposable runner.
The replay measures composition rather than runner startup or Git network
publication. It reports product identity and elapsed time without treating
a theoretical target as a measured result.

## Publication boundaries

GitHub composition and the Hub adapter have independent source invalidation.
Changes confined to the Hub adapter trigger only its publication workflow;
the Hub compares file identities and commits additions and obsolete owned
assets atomically, using the observed parent revision. It never stages a
copy of a canonical asset. Source analysis resolves a branch to an immutable
commit and its actual tree before listing or fetching files, so a moving
branch cannot mix two snapshots.

The native probe cache uses measured compute cost per retained byte, frequency
and eviction aging rather than indiscriminate LRU. Expensive compressed
results compete fairly with short-lived display rasters under the same byte
budget. Operator statistics expose hits, shared work, evictions and computed
bytes; heap compaction bounds stale priority records. Cache policy is not
part of physical texture identity, so changing admission or eviction does
not invalidate completed encodings.

Animated delivery assembles immutable raster payloads only into the final
SVG. Workload inspection uses the same vector program and the exact first
64 Base64 characters of each embedded definition, sufficient for the
existing raster-header parser. This preserves the delivered bytes and
reported dimensions/counts without scanning the compressed pixel payload
for SVG elements.

The physical recipe catalog interns frame identities by source and appearance,
and page identities by stable frame-index array and display lattice. Resolved
frame tables are owned by the immutable delivery result, so equivalent views
reuse them without allocating duplicate maps. Texture and shadow tracks consume
the same footage traversal. Animated publication hashes and writes one UTF-8
buffer; output filenames and serialized SVG bytes are unchanged.

## Delivery-local texture projection

Physical texture pages remain the expensive, persistent rate-distortion
products. A separate delivery projection collects the actual frame subset
across every actor and playback alias in one surface. It decodes a source
page once, crops or repacks the selected cells with their original two-texel
sampling neighborhood, then uses lossless WebP. A projection replaces the
original only if both compressed bytes and decoded area decrease. The
logical pose coordinates, frame clock and clip rectangles remain unchanged.
Projection receipts live in the existing delivery store and retain the
physical parent while a current surface uses the projected product. This
reduces visitor payload without invalidating the physical encoder cache.

## Actor-local animation program

Every actor now owns a single discrete internal texture reference channel,
translation channel and frame clip, rather than one animated visibility and
geometry tree per physical atlas page. All channels use the original native
clock and frame samples. The delivery linker qualifies references in SMIL
`href` values alongside ordinary fragment references, so independent and
shared documents retain the same resource identities. No external resource
or script is required by the SVG. This reduces browser animation nodes and
program bytes without changing the physical textures or sampling cadence.
