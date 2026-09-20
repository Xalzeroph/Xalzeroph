# Hash-based GitHub Profile updater

The profile is generated entirely inside GitHub. There is no webhook receiver, GitHub App, Vercel deployment, external server, or per-repository workflow.

## Flow

```text
GitHub Actions schedule
        ↓
fetch lightweight repository index
        ↓
canonicalize profile-relevant metadata
        ↓
SHA-256 snapshot hash
        ↓
        ├─ unchanged → exit immediately
        │              no README rewrite
        │              no SVG rewrite
        │              no commit
        │
        └─ changed   → fetch full source-repository metadata
                       recompute selected systems
                       recompute research signals
                       recompute metrics
                       recompute recent work
                       regenerate monochrome SVG modules
                       update README
                       write new snapshot hash
                       commit once
```

## What participates in the snapshot

For every public repository owned by `Xalzeroph` except the profile repository and `Xalzeroph.github.io`:

- repository name / full name
- fork state
- archived state
- visibility
- description
- topics
- primary language
- stars
- forks
- `pushed_at`

The list is normalized and sorted before hashing, so API ordering does not create false updates.

## Schedule

The updater runs once per hour at minute 17.

A scheduled run does not force regeneration. If the SHA-256 snapshot matches `.profile-state.json`, the Node process exits before full repository fetches, SVG generation, or file writes.

## Forced regeneration

Two cases intentionally bypass the hash:

- manual `workflow_dispatch`;
- changes to the updater script or workflow itself.

This guarantees that generator/design changes rebuild the artifacts even when repository metadata has not changed.

## Scaling

Repository discovery is automatic and paginated in batches of 100. New public repositories require no configuration and no local workflow.

The profile remains data-driven:

- Selected Systems are ranked from live repository signals.
- Research Signals are inferred from live repository topics plus repository names/descriptions.
- Open-source Pulse comes from live repository counts, stars, forks, languages, and activity.
- Recent Work comes from live `pushed_at` order.

No repository names, research-domain list, statistics, or recent-work entries need manual maintenance.


## Locale model

The profile is bilingual without introducing a second source of truth.

- `README.md` is the canonical English fallback rendered by GitHub on the profile page.
- `README.zh-CN.md` is the Simplified Chinese mirror.
- Generated visual modules and the profile header have English/Chinese × light/dark variants.
- Both README files and all locale-specific SVGs are maintained by the same GitHub-native update pipeline and are included in the same integrity/fast-path surface.
- Repository names, programming-language names, topics, release names, and repository-authored descriptions remain source data. Interface labels, explanatory copy, and generated visual semantics are localized.

GitHub Profile README Markdown cannot execute JavaScript and does not expose the viewer's GitHub UI locale. Therefore the profile itself cannot truthfully auto-select a README from the visitor's GitHub language. English remains the platform-safe default, with an explicit English / 中文 switch.

The companion GitHub Pages site can perform automatic locale resolution. Profile links preserve intent with `?lang=en` or `?lang=zh`; on a direct site visit, Chinese browser locales resolve to Chinese, English locales resolve to English, and every other locale falls back to English.
