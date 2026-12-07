# Operations

## Workflow coordination

The [update workflow](../.github/workflows/update-profile.yml) serializes
writer runs in a single concurrency group. Pull-request previews have a
separate group and do not publish. A writer checks out the latest main,
reconciles visitor state and plans from the last committed build receipt.
Pending workflow events may be coalesced by GitHub; input reconciliation
does not depend on replaying every push event.

The source stages run only when required by the plan or the existing
freshness schedule. Scene planning precedes the Blender launch. Reusable
native analysis, frame and delivery products are restored from CI caches.

## Request policy

`src/sources/client.mjs` owns the GitHub request admission mechanism.
It limits concurrent admission, adjusts the window after throttling,
shares cooldown within a client, spaces search requests using advertised
resource limits, and coalesces identical in-flight ordinary GETs.
Repository analysis also retains conditional ETag requests and
content-identified Git blobs.

Separate CLI processes do not share an in-memory admission window.
GitHub service-side restrictions and actual rate limits remain external
constraints.

## Publication

`tools/publish-profile.sh` stages generated output and the successful
build receipt together. An unchanged tree produces no commit. A
candidate commit is based on the observed main revision and pushed using
an explicit expected-reference lease. Concurrent changes to protected
inputs or outputs supersede that candidate. Unrelated changes may be
retained through rebasing before another fenced publication attempt.

The Hugging Face adapter publishes from a committed Git snapshot.
Scheduled or manual reconciliation provides another opportunity when a
previous Hub upload failed.

## Recovery

Inspect the failed workflow step and its logs. If compilation fails,
the published receipt remains unchanged. The next eligible run plans
against the surviving published state. If the remote branch is deleted,
restore it through an authorized repository operation; the writer must
not recreate or overwrite it implicitly.

Use GitHub's workflow dispatch for manual reconciliation after resolving
a source or environment issue. Do not manually edit generated fingerprints
to mark an incomplete build as successful.

Stage-specific input reconciliation prevents a change confined to platform
analysis from forcing source collection. Runtime snapshot changes are not
source-code changes. Workflow action identities are pinned where verified;
see the [GitHub secure-use guidance](https://docs.github.com/en/actions/reference/security/secure-use).
