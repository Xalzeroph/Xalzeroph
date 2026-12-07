# Engineering documentation

This directory documents the software behind the personal profile. The
generated [English](../README.md) and [Chinese](../README.zh-CN.md) profile
pages remain the public presentation of the owner's research and work.

| Document | Responsibility |
| --- | --- |
| [Architecture](ARCHITECTURE.md) | System boundaries, data flow, ownership |
| [Development](DEVELOPMENT.md) | Toolchain, commands, contribution conventions |
| [Compiler](COMPILER.md) | Recipes, dependency closures, incremental execution |
| [Simulation](SIMULATION.md) | Habitat, population, behavior, reservations, memory |
| [Rendering](RENDERING.md) | Motion assets, Blender, SVG delivery |
| [Operations](OPERATIONS.md) | Workflow coordination, request admission, publication |
| [Performance](PERFORMANCE.md) | Complexity, committed metrics, measurement limitations |

The dated `PROFILE_*` files and [hash-based update design](HASH_BASED_PROFILE_UPDATE.md)
are historical design records, not current implementation specifications.
Current implementation documents take precedence when they differ.

Project-wide contribution, security, support and conduct guidance lives in
the account's [.github repository](https://github.com/Xalzeroph/.github).
See [licensing and attribution](../THIRD_PARTY_NOTICES.md) before reusing
assets or generated visual compositions.
