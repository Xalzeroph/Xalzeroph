#!/usr/bin/env bash
set -euo pipefail

# Source and generated output form one publication transaction.
outputs=(README.md README.zh-CN.md profile-data.json assets/ data/profile/ .profile-state.json .profile-platform-state.json)
protected=(src/ python/ tools/ huggingface/ .github/ data/ assets/ README.md README.zh-CN.md profile-data.json .profile-state.json .profile-platform-state.json package.json pnpm-lock.yaml pyproject.toml uv.lock .python-version tsconfig.json biome.json)
base=$(git rev-parse HEAD)
printf 'published=false\n' >> "$GITHUB_OUTPUT"
git add -A -- "${outputs[@]}"
if git diff --cached --quiet; then
  echo "Repository snapshot unchanged; nothing to publish."
  exit 0
fi

git config user.name "$PROFILE_OWNER"
git config user.email "$PROFILE_OWNER_ID+$PROFILE_OWNER@users.noreply.github.com"
git -c diff.renames=false commit --quiet -m "Update profile data"
publish() {
  local expected=$1
  # The candidate is always a direct child of the observed branch head.
  # An explicit lease also rejects deletion or a concurrent history rewrite.
  git push --force-with-lease="refs/heads/main:$expected" origin HEAD:refs/heads/main
}
if ! publish "$base"; then
  # Only fetch on conflict. A missing branch is not silently recreated.
  git fetch --no-tags origin refs/heads/main
  remote=$(git rev-parse FETCH_HEAD)
  if [ "$remote" = "$base" ]; then
    exit 1
  fi
  # An unrelated commit can be preserved without repeating compilation.
  # Changed inputs or generated products instead require the next writer.
  if ! git diff --quiet "$base" "$remote" -- "${protected[@]}"; then
    echo "Publication superseded by changed inputs or outputs on main."
    exit 0
  fi
  git rebase --onto "$remote" "$base"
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
echo "Published $(git rev-parse HEAD)"
