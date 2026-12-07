# Licensing and third-party notices

## Scope

The Apache-2.0 license in [LICENSE](LICENSE) applies to original software
and technical documentation in this repository for which the contributors
have the right to grant that license. This includes the compiler, domain
models, simulation algorithms, rendering implementation, publishing
adapters, build configuration, and original technical documentation.

The license does not extend to third-party material, personal identity
and biographical content, photographs, personal branding, research
publications, externally sourced data, or the visual assets themselves
unless separately identified as licensed. Generated compositions may
contain both original and third-party material. Reusing the renderer does
not establish permission to reuse its input assets or output artwork.

## Bundled resources

| Resource | Upstream | Licensing and attribution |
| --- | --- | --- |
| Octicons | [primer/octicons](https://github.com/primer/octicons) | MIT; retain [the bundled notice](assets/icons/octicons.LICENSE). |
| Simple Icons | [simple-icons/simple-icons](https://github.com/simple-icons/simple-icons) | CC0-1.0 icon data as recorded in the local catalog. Brand marks remain subject to applicable trademark rights. |
| Naiwa native animation frames | [ChanglinY/naiwa](https://github.com/ChanglinY/naiwa/tree/9d938d98607955aceb5947be0112746cfb875a9d) | No explicit media license identified in the recorded provenance. No redistribution or reuse permission is asserted by this project. |
| Naiwa original animation frames | [tzshuai07/naiwa](https://github.com/tzshuai07/naiwa/tree/ee5d4a4fbfea6214de6fc296cf6234eb3befeb75) | Upstream repository MIT notice is preserved in [SOURCE-LICENSE.txt](assets/naiwa/SOURCE-LICENSE.txt). Original character and media rights have not been established. |

The [Naiwa manifest](assets/naiwa/manifest.json) records the immutable
source revisions and derived frame atlas fingerprints. Derived textures,
wardrobe composites and SVGs that embed those frames retain the same
underlying rights constraints. The software license does not resolve
the outstanding media-rights questions.

The icon catalogs reside in [assets/icons](assets/icons/). Simple Icons
version and license metadata are generated from the locked package by
`pnpm run profile:brand`.

## Dependencies and public data

Runtime and development dependencies remain under their upstream licenses.
The authoritative dependency inventories are [pnpm-lock.yaml](pnpm-lock.yaml)
and [uv.lock](uv.lock); the Blender runtime is obtained separately under
its upstream license.

GitHub, ORCID, Hugging Face and other public-source metadata remain
subject to applicable source terms and rights. External publication
titles, identifiers, links, repository descriptions and visitor content
are not relicensed by their inclusion in a snapshot.

For questions about a particular file, use its recorded provenance and
the relevant upstream license rather than inferring permission from the
root software license.
