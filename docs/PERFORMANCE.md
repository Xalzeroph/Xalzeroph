# Performance

## Committed delivery baseline

The following values are derived from the committed
[delivery metrics](../data/profile/delivery-metrics.json) for snapshot
`cf62dcd8dc851417df36006148ba42198f659d080752c9b6920a4f60fb5302b8` at Git revision
[`5968b3fad250`](https://github.com/Xalzeroph/Xalzeroph/commit/5968b3fad250334e87c9d50cabe04dd63f72d34f).
MB denotes decimal megabytes. Values are unique uncompressed document
bytes selected for each view, not observed HTTP transfer sizes.

| Locale | Viewport | Theme | Unique images | Total MB | Expanded MB | Hero MB |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| English | desktop | light | 79 | 60.18 | 50.84 | 2.22 |
| English | desktop | dark | 79 | 60.13 | 50.80 | 2.22 |
| English | mobile | light | 78 | 53.31 | 44.32 | 3.02 |
| English | mobile | dark | 78 | 53.26 | 44.28 | 3.02 |
| Chinese | desktop | light | 75 | 56.01 | 48.03 | 2.20 |
| Chinese | desktop | dark | 75 | 55.96 | 47.98 | 2.20 |
| Chinese | mobile | light | 76 | 67.21 | 52.22 | 4.78 |
| Chinese | mobile | dark | 76 | 67.16 | 52.18 | 4.78 |

The committed animated inventory contains 302 surfaces
in 302 documents, with 472.95 MB of
aggregate animated delivery bytes across variants. The selected-view
rows above, not the aggregate inventory, describe one page selection.

## Algorithmic costs

| Operation | Cost |
| --- | --- |
| Shared source analysis | One parse per unique source module in a build |
| Closure traversal | Linear in reachable vertices and edges, excluding parsing |
| Artifact execution | Work proportional to pending recipes, plus recipe planning |
| Resource-history aggregation | One traversal of active history per placement |
| Latest eligible contribution | Linear selection |
| Phase breakpoints | Unique event storage followed by sorting |
| Ordinary GET coalescing | One in-flight request per identical URL within the client |

These are properties of individual operations. They do not imply an
end-to-end runtime guarantee.

## Measurement

The compiler writes delivery metrics and the visual inventory under
`data/profile/`. Workflow step timings measure CI execution. Browser
performance requires separate cold-cache and warm-cache measurements,
including actual transfer bytes, image decoding, rendering and animation
frame behavior.

Do not treat content-addressed filenames, static delivery, or the
generated metrics as evidence of millisecond page loading. Report the
snapshot, browser, device, cache state and measured statistic with any
latency result. Large embedded animated documents remain a significant
delivery cost in this baseline.

Unchanged animated documents now reuse their materialized delivery product
and measured metadata. The compiler hashes the independent vector source
rather than reconstructing embedded raster payloads. Cache reuse counts
are emitted in the build log; actual wall-clock savings require comparable
warm and cold builds.
