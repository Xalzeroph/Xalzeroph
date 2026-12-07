# Profile icon system

The authority is `src/presentation/icons/`: `semantics.mjs` selects glyphs by role, `catalog.mjs` resolves native platform brands, `render.mjs` renders official Octicons, and `rails.mjs` produces identity, language and chapter navigation assets from one optical layout. Geometry tokens belong to `PROFILE_NATIVE_LAYOUT`. Native metadata and resource-title art share the same paths; asset recipes are consumed by the existing incremental compiler.

Source artwork remains independent: official brand marks, Primer Octicons, data-derived language colors, GitHub achievement artwork, chapter illustrations, and Naiwa habitat objects. Habitat objects share their model-space geometry with visitor feedback; their spatial simulation is not an interface icon renderer. Generated assets belong to the existing Atelier delivery pipeline. See [brand-sources.md](brand-sources.md) for provenance.
