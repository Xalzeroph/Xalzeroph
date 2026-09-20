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

The generated profile is bilingual without introducing a second data pipeline.

- `README.md` is the canonical English fallback rendered by GitHub on the profile page.
- `README.zh-CN.md` is a generated Simplified Chinese mirror.
- Every generated visual module has four variants: English/Chinese × light/dark.
- Both README files are produced by the same generator from the same live GitHub snapshot.
- The fast-path hash and validator treat both locales as one generated artifact, so they cannot drift independently.
- Repository names, programming-language names, topics, and repository-authored descriptions remain source data; interface labels and explanatory copy are localized.
- Links from the English README open the website with `?lang=en`; links from the Chinese README use `?lang=zh`.

GitHub Profile README Markdown does not expose the viewer's GitHub UI locale and cannot execute JavaScript. Therefore the profile itself cannot truthfully auto-select a README based on the visitor's GitHub language. English remains the platform-safe default and the profile provides an explicit English / 简体中文 switch.

The companion GitHub Pages site performs automatic locale selection before CSS is applied. Chinese browser locales resolve to Chinese, English locales resolve to English, and every other locale falls back to English. A visitor's explicit language choice is persisted and takes precedence over later automatic detection.
