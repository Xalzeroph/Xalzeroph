# Event-driven profile sync

The GitHub Profile README is regenerated from live public repository metadata without polling.

## Event flow

```text
GitHub repository event
        ↓
GitHub App webhook
        ↓
Vercel Function: /api/github-webhook
        ↓
verified repository_dispatch(source-updated)
        ↓
Xalzeroph/Xalzeroph · Update profile
        ↓
README + generated monochrome SVG modules
```

The Profile repository itself and `Xalzeroph.github.io` are ignored by the bridge so generated commits do not create refresh loops.

## Events

The GitHub App should subscribe to repository events that can alter generated profile data:

- Push
- Repository
- Star
- Fork
- Release

A repository event is especially important because description, topics, visibility, archival state, rename, and related metadata can change without a code push.

## GitHub App

Install one GitHub App on **All repositories** for the `Xalzeroph` account.

Repository permission:

- **Contents: Read & write**

This is required because the bridge uses an installation token to call GitHub's `repository_dispatch` endpoint on `Xalzeroph/Xalzeroph`. The endpoint requires repository Contents write permission.

Webhook URL after deployment:

```text
https://<deployment>/api/github-webhook
```

Generate a webhook secret and use the same value for the App and deployment environment.

## Deployment environment

Required secrets:

```text
GITHUB_APP_ID
GITHUB_APP_PRIVATE_KEY
GITHUB_WEBHOOK_SECRET
```

Optional overrides:

```text
PROFILE_OWNER=Xalzeroph
PROFILE_REPO=Xalzeroph
```

The private key can be stored with literal newlines or with escaped `\n`; the bridge accepts both.

## No polling

The Profile workflow has no schedule trigger. It runs only when:

- a verified source event reaches the bridge and produces `repository_dispatch`;
- the updater/workflow implementation itself changes;
- it is manually dispatched for testing or recovery.

New repositories require no README edit or repository-local workflow when the GitHub App installation scope is **All repositories**.
