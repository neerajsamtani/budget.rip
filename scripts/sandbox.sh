#!/usr/bin/env bash
# Run the whole app offline: a freshly seeded Postgres database and fake Venmo, Splitwise and Stripe clients,
# so nothing touches real data or credentials. Needs a local Postgres server; server/sandbox.env says where.
# Open http://dev.localhost:5173/ and log in as sandbox@budgit.local / sandbox-password. Stop with Ctrl-C.
set -euo pipefail

cd "$(dirname "${BASH_SOURCE[0]}")/.."
export BUDGIT_SANDBOX=1
# Flask's reloader forks a child, so stop the whole process group rather than one PID
trap 'trap - EXIT; kill 0' EXIT INT TERM

(cd server && uv run python -m sandbox.seed)
(cd server && exec uv run python application.py) &
server_pid=$!
until curl -sf http://dev.localhost:4242/api/ >/dev/null; do
  kill -0 "$server_pid" 2>/dev/null || { echo "The sandbox API server exited during startup" >&2; exit 1; }
  sleep 0.5
done

# Shell values take precedence over client/.env, which may point at the real API
VITE_API_ENDPOINT=http://dev.localhost:4242/ VITE_STRIPE_PUBLIC_KEY=pk_test_sandbox npm --prefix client start
