#!/usr/bin/env bash
# Record a UI change for its PR: run one capture script against origin/main, then against this checkout, both on
# the sandbox, saving to client/pr-media/before/ and client/pr-media/after/.
# Usage: bash scripts/pr-capture.sh client/e2e/<name>.capture.ts [--after-only]
set -euo pipefail

capture=$(realpath "$1")
cd "$(dirname "${BASH_SOURCE[0]}")/.."
root=$PWD
rm -rf client/pr-media

if [[ "${2:-}" != "--after-only" ]]; then
  base=$(mktemp -d)/budgit-main
  git fetch -q origin main
  git worktree add -q --detach "$base" origin/main
  trap 'git -C "$root" worktree remove --force "$base"' EXIT
  # Both runs use this branch's capture tooling, so only the app code differs between before and after
  cp "$capture" client/e2e/helpers.ts client/playwright.config.ts "$base/client/e2e/"
  mv "$base/client/e2e/playwright.config.ts" "$base/client/"
  npm --prefix "$base/client" ci --legacy-peer-deps --no-audit --no-fund >/dev/null
  (cd "$base/server" && uv sync --locked -q)
  (cd "$base/client" && CAPTURE=1 PR_MEDIA_DIR="$root/client/pr-media/before" npx playwright test "$(basename "$capture")")
fi

(cd client && CAPTURE=1 PR_MEDIA_DIR="$root/client/pr-media/after" npx playwright test "$(basename "$capture")")
ls -R client/pr-media
