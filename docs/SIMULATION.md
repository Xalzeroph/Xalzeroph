# Naiwa simulation

The simulation is a procedural model compiled into static SVG animation
documents. It derives a world from the profile's rendered surfaces and
visitor state rather than running per page visit.

## Responsibilities

| Subsystem | Ownership |
| --- | --- |
| `world/` | Habitat geometry, activity, ecological resources and placement |
| `population/` | Population sampling and demography |
| `planning/` | Colony trajectories, phase feasibility and continuous reservations |
| `behavior/` | Visit memory, social interactions, expression and statistics |
| `motion/` | Native clip descriptors, contact geometry, sampling and timelines |
| `appearance/` | Wardrobe demand and texture caches |
| `rendering/` | Actor and resource SVG expression |

The simulation uses the motion library's occupied body geometry for
physical reasoning and native atlas coordinates for drawing. Route
reservations express time intervals, continuous position and body
envelopes. The phase solver constructs breakpoints and forbidden
intervals, then samples permissible periodic phases. The scheduler
evaluates collision and social contact relations in the same coordinate
system.

Memory and resource stock are reconciled against the source date and
active visitor records. Replaying the same publication must not be
interpreted as an independent day of ecological evidence. Resource
consumption is associated with source identities.

The Python wardrobe pipeline registers source frames, computes contact
and attachment geometry, composites material layers, and produces sparse
texture encodings consumed by the SVG renderer.

The [source manifest](../assets/naiwa/manifest.json) records native asset
provenance. The simulation software license does not establish permission
to reuse the underlying character media.

Prone rest is a single registered native frame held for its entire scheduled
interval. Entry and recovery use explicit native transitions; expressive and
social cycles use upright meeting reservations instead. Derived rest transitions
are not part of the generic gesture graph.

Native-motion discovery and behavior selection are separate responsibilities.
The repertoire groups eligible action paths by dominant native motion and
normalizes their sampling mass by the number of available variants. Route,
idle and social selection share this policy. Native frame coverage reports
unique scheduled source frames separately from executed clip identifiers;
reversal, repetition and subdivision do not inflate this coverage.

Behavior selection tracks native-duration exposure in the planned cycle as well
as durable history. Idle expression traverses the actor's complete ordered
timeline, carrying energy through movement, transfers, rest and inserted
social gestures. All fatigue updates use the same exponential recovery law.

Final energy uses the affine periodic fixed point of the scheduled actor clock.
Coverage reuses the sampled native footage of the SVG renderer, and reports
expressive, quiet, visible and moving time separately, plus time-weighted
effective motion-family count. These are simulated behavior observations, not
independent user-clock synchronization across GitHub images.

Group diversity uses the nominal circular clock, not just cumulative action
counts. Phase selection adds exact overlap costs for matching visible native
motion families. Independent idle expression integrates other actors' motion
occupancy over each candidate sequence and reduces its probability when
similar motion is already being performed. Seeded actor order and immediate
reservation updates share current-cycle evidence. Existing social sequences,
prone holds and collision reservations remain authoritative. The world report
records same-family visible pair-seconds before and after idle expression.
GitHub loads separate SVGs independently, so this is nominal synchronization;
no browser-wide clock is assumed.

Synchrony distinguishes native motion family from broad visual mode (locomotion,
quiet, prone, expression). Both phase and ordinary gesture choice use their
mean overlap. Gesture selection compares replacement cost with the quiet
interval it replaces. The nominal pair exposure report also includes an
analytical independent-uniform-clock expectation computed from each actor's
visible time marginals. This expectation is a model of independent loading,
not a measured visitor session. The report's per-category integration runs
in one event sweep rather than scanning all categories at every breakpoint.

Quiet is an explicit alternative at an expressive renewal opportunity, not a
failure to generate motion. Its prior mass equals the entire feasible gesture
mixture, so catalog growth cannot force constant movement. Replacement costs
combine nominal and independent-clock native-family and visual-mode overlap.
The report counts quiet and expressive choices separately. This preserves
natural pauses while accounting for independently loaded image clocks.
