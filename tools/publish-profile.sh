#!/usr/bin/env bash
set -euo pipefail

# A validated generated snapshot is one publication transaction. Its recorded
# build inputs remain the inputs that actually produced it, even when a later
# source-only commit has arrived. Never replace a newer generated snapshot.
mapfile -t profile_pages < <(node --input-type=module -e "import { PROFILE_PAGES } from './src/presentation/layout/variants.mjs'; console.log(PROFILE_PAGES.map(page => page.file).join('\\n'))")
outputs=("${profile_pages[@]}" profile-data.json assets/ data/profile/ .profile-state.json .profile-platform-state.json)
base=$(git rev-parse HEAD)
printf 'published=false\n' >> "$GITHUB_OUTPUT"
time git add -A -- "${outputs[@]}"
if git diff --cached --quiet; then
  echo "Repository snapshot unchanged; nothing to publish."
  exit 0
fi

git config user.name "$PROFILE_OWNER"
git config user.email "$PROFILE_OWNER_ID+$PROFILE_OWNER@users.noreply.github.com"
time git -c diff.renames=false commit --quiet -m "Update profile data"
candidate=$(git rev-parse HEAD)
publish() {
  local expected=$1
  # The candidate is always a direct child of the observed branch head.
  # An explicit lease also rejects deletion or a concurrent history rewrite.
  time git push --force-with-lease="refs/heads/main:$expected" origin "$candidate":refs/heads/main
}
if ! publish "$base"; then
  # Only fetch on conflict. A missing branch is not silently recreated.
  git fetch --no-tags origin refs/heads/main
  remote=$(git rev-parse FETCH_HEAD)
  if [ "$remote" = "$base" ]; then
    exit 1
  fi
  # Source-only commits must not starve visitors of validated artwork.
  # The build-input stamp still describes the original snapshot, so the next
  # writer observes changed sources and compiles their new output.
  if ! git diff --quiet "$base" "$remote" -- "${outputs[@]}"; then
    echo "Publication superseded by changed generated products on main."
    exit 0
  fi
  # The output and source changes are disjoint. Merge only Git trees in
  # a private index instead of replaying the generated files on disk.
  index=$(mktemp)
  rm -f "$index"
  trap 'rm -f "$index"' EXIT
  # Resolve unilateral deletions as well as additions: obsolete delivery
  # variants are intentionally removed by the generated snapshot.
  GIT_INDEX_FILE="$index" git read-tree -i -m --aggressive "$base" "$remote" "$candidate"
  tree=$(GIT_INDEX_FILE="$index" git write-tree)
  candidate=$(printf '%s\n' 'Update profile data' | git commit-tree "$tree" -p "$remote")
  if ! publish "$remote"; then
    git fetch --no-tags origin refs/heads/main
    if [ "$(git rev-parse FETCH_HEAD)" != "$remote" ]; then
      echo "Publication superseded by a concurrent writer."
      exit 0
    fi
    exit 1
  fi
fi
printf 'published=true\n' >> "$GITHUB_OUTPUT"
echo "Published $candidate"
