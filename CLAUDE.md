# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Philosophy

**"Every line of code is a liability"**

- **Prefer editing over adding**: Modify existing functions to be more extensible rather than creating new ones
- **Minimize code**: Write only what's necessary to accomplish the task - no more, no less
- **Prioritize readability**: Code should be easily understood by developers jumping into the codebase.
- **Prudent comments**: Only add comments for things that are not obvious when reading the code, or when summarizing large chunks of code when a comment would greatly improve readability. Comments should generally talk about _why_ the code is doing what it's doing and not just _what_ the code is doing.
- **Favor maintainability**: Simple, clear solutions over clever ones
- **Keep it accessible**: New developers should be able to quickly understand and make changes

## Project Overview

Budgit is a personal finance app. It aggregates transactions from Stripe (bank connections), Venmo, Splitwise and manual cash entries, files them into categorized expenses, and shows where the money went.

- `client/` - React 18 + TypeScript (Vite, shadcn/ui, Tailwind CSS 4, TanStack Query, React Router 6, Jest)
- `server/` - Flask 3 + APIFlask on Python 3.12+ (SQLAlchemy 2, PostgreSQL, Alembic, Flask-JWT-Extended, pytest)

### Data Flow
1. **Ingestion**: `venmo_to_line_items`, `splitwise_to_line_items` and `stripe_to_line_items` store raw API data in `transactions`
2. **Normalization**: each transaction becomes one row in `line_items`; the unique `transaction_id` prevents duplicates when APIs are re-fetched
3. **Filing**: line items start unfiled and wait in the Inbox. The user files each one, together with any transactions linked to it (a friend's Venmo payback, a Splitwise split created from the Inbox), as an `event` (many-to-many via `event_line_items`) with a category and tags. The UI calls events "expenses", and an expense's amount is the net of its line items
4. **Suggestions**: `event_hints` are user-defined CEL rules (called "Rules" in Settings) that prefill event name/category; `event_suggestions` store materialized single-line-item suggestions and their review state

All tables are defined in `server/models/sql_models.py`.

## Common Commands

```bash
# Client
cd client
npm start                       # Dev server on http://dev.localhost:5173
npm test                        # All tests once; `npm test -- <file>` for one file
npm run lint                    # ESLint (warnings allowed, errors fail CI)
npm run typecheck               # TypeScript check (fails CI)
npm run build                   # Production build
npm run test:e2e                # Playwright end-to-end tests against the sandbox (see Local Development)
npm run generate:api:from-file  # Regenerate src/types/api.generated.ts from server/openapi.json

# Server
cd server
uv run python application.py                                # Run the API on dev.localhost:4242
make test                                                   # All tests, verbose
uv run python -m pytest tests/test_auth.py::test_fn_name    # Single test
make lint / make lint-fix                                   # ruff check + format
make openapi                                                # Regenerate the checked-in openapi.json
make sandbox                                                # Recreate and seed the sandbox database
uv run alembic revision --autogenerate -m "description"     # New migration
uv run alembic upgrade head                                 # Apply migrations
```

Dependencies are managed by uv (`uv sync`, `uv run <command>`). `make help` lists all Make targets.

## Code Conventions

### Client
- Use `@/` for absolute imports (maps to `src/`)
- Pages in `src/pages/`, components in `src/components/`, shadcn/ui primitives in `src/components/ui/`
- Three screens, in a sidebar on desktop and bottom tabs on phones: Inbox (`/inbox`, filing, splitting and linking), Spending (`/`, totals, comparisons and charts for a month or a year, with the period in the URL) and Accounts (`/accounts`, connected accounts, and every transaction at `?view=transactions`). Expenses and transactions have detail pages at `/events/:id` and `/line_items/:id`; `App.tsx` redirects the routes of the pages these replaced
- All API calls go through TanStack Query hooks in `src/hooks/useApi.ts`, using `axiosInstance` (`src/utils/axiosInstance.tsx`: cookies, CSRF header, 401 redirect)
- Toasts via `showSuccessToast()` / `showErrorToast()` from `src/utils/toast-helpers.ts`. Filing uses `showFiledToast()` from `src/utils/filingToast.tsx` for its compact Undo action
- The unfiled line items behind the Inbox, its count badge and Spending's unfiled note are one query, `useUnfiledLineItems()`. On success, both filing mutations call `recordFiling()` to remove filed items from its cache and update recent category counts. Keep server data in the query cache.

### Server
- Routes are APIFlask `APIBlueprint`s in `resources/`, registered in `application.py`
  - Request/response bodies are pydantic schemas in `resources/schemas/`, declared with `.input()`/`.output()` so every route is in the OpenAPI spec. `resources/category.py` is the reference pattern
  - `.output()` drops any field its schema doesn't declare. For keys that are present only sometimes, use a `TypedDict(total=False)` rather than optional model fields, which would send `null` for each missing key
- Data access: reads in `queries.py`, writes/domain operations in `domain.py`, model-to-dict conversion in `serializers.py`, bulk upserts in `utils/pg_bulk_ops.py`, event writes in `utils/pg_event_operations.py`
- External API clients in `clients.py`; environment variables and constants in `constants.py`
- Type hints encouraged

### API Patterns
- All routes are prefixed with `/api/`
- Auth: JWT in an HTTP-only cookie, CSRF token in the `X-CSRF-TOKEN` header; protected endpoints use `@jwt_required()`
- Responses are `{"data": ..., "message": ...}`; errors are `{"error": ...}` (`application.py` maps APIFlask's default error shape)
- API contract: CI dumps the OpenAPI spec from the server, regenerates `client/src/types/api.generated.ts` from it, and fails if the committed types differ. After changing an endpoint, run `make openapi` then `npm run generate:api:from-file` and commit both files

## Testing

- **Name tests as statements of fact** about system behavior: `'line items are fetched on mount'`, not `'fetches data'`
- **Assert exact values**: prefer `assert data["error"] == "expected message"` over `assert "error" in data`. A test that only checks structure (key exists, status code) can pass even when the wrong code path runs.
- **Check changes end to end before calling them done.** A change to what users see, or to how the client and server work together, isn't done when the unit tests pass. Run `npm run test:e2e`, then open the changed screen in the sandbox (`bash scripts/sandbox.sh`, see Local Development) and use it; stop the sandbox before running the suite again, since the suite starts its own. Never start the app with `server/.env` to check a change: it points at real accounts.
- **Show UI changes in the PR.** A PR that changes what users see includes screenshots of the changed screens, with a before and after when an existing screen changes, and a short recording when the change is an interaction. See End-to-end below for how. Capture only from the sandbox: the repo is public, so real data must never appear.

### Client
- Jest + React Testing Library (jsdom). Render with `src/utils/test-utils.tsx`, which also `jest.mock`s `axiosInstance`; stub API calls with `mockAxiosInstance`.
- **Simulate user behavior**: prefer clicking buttons and typing over manipulating props via `rerender`, so the component's event handlers and state run as users would experience them.
- **Let async work finish inside its test**: a mocked promise that resolves after its test ends calls shared mocks during a later test and causes order-dependent failures. Await the UI settling (e.g. button re-enabled) before ending a test, and hold slow responses with a deferred promise the test resolves itself rather than a `setTimeout` (see `FinancialConnectionsForm.test.tsx`)

### End-to-end
- `client/e2e/` holds a few Playwright journeys through the real client and API, run against the sandbox (below). `playwright.config.ts` starts `scripts/sandbox.sh` itself and refuses to reuse a running server, so the suite can never hit real data. Add a journey when a change spans client and server in a way unit tests can't show; keep the suite small.
- PR screenshots come from a throwaway, git-ignored `client/e2e/<name>.capture.ts`: a Playwright test that calls `logIn(page)` from `e2e/helpers.ts`, then saves with `page.screenshot({ path: mediaPath('x.png') })` (or `locator.screenshot`). For a recording, navigate to the screen first, then wrap the interaction in `await record(page, 'x.webm', async () => { ... })`, which records only those steps at a readable pace. `bash scripts/pr-capture.sh client/e2e/<name>.capture.ts` runs it on `origin/main` and on your checkout, into `client/pr-media/before/` and `after/`; pass `--after-only` for a new screen. Attach the files with `gh pr create` or `gh pr edit --attach <file>` (gh 2.99 or later; 10 MB per file). In `--body-file`, write `![Before](before/x.png)` image links relative to the body file, and gh replaces them with the uploaded URLs. Look at every image before attaching it.

### Server
- `tests/conftest.py` sets `DATABASE_HOST=sqlite` and `DATABASE_NAME=:memory:` before any import, so tests run against in-memory SQLite with tables recreated per test and never touch a real database. Keep that ordering when adding imports.

## Local Development

For a new checkout or worktree, use Node.js 22 and the `uv` CLI, then run from the repository root:
```bash
ENV_SOURCE="/absolute/path/to/configured/budgit" bash scripts/setup.sh
```
The script copies missing `server/.env` and `client/.env` from the configured checkout (private permissions, existing files preserved) and installs dependencies from the lockfiles. Without a configured checkout, copy each `.env.example` to `.env` and fill in credentials first. It does not run migrations (`cd server && uv run alembic upgrade head`) or refresh financial data. Then start the server and client with the commands above.

Notes that aren't obvious from `.env.example`:
- `VITE_API_ENDPOINT` must include the trailing slash (`http://dev.localhost:4242/`)
- The cron-triggered `/api/refresh/scheduled` endpoint requires `SCHEDULED_REFRESH_SECRET` in the `X-Refresh-Secret` header and rejects every request if the variable is unset
- Open the client at `http://dev.localhost:5173/`, the server's default CORS origin. Vite uses `strictPort`, so it fails rather than move to an origin the backend rejects; a different host or port needs a matching `CORS_ALLOWED_ORIGINS` entry and a backend restart

### Sandbox

`server/.env` points at real data and live Venmo, Splitwise and Stripe accounts. To run the app without them, which is the way to check a change in the browser, use the sandbox:
```bash
bash scripts/sandbox.sh   # Seed, then serve the API and client; log in as sandbox@budgit.local / sandbox-password
```
`BUDGIT_SANDBOX=1` makes `constants.py` load the committed `server/sandbox.env` instead of `.env`, and makes `clients.py` use the offline fakes in `server/sandbox/fakes.py`. `make sandbox` drops and recreates the `budgit_sandbox` database, migrates it, and fills it by running the real refresh code against those fakes (`server/sandbox/seed.py`, data in `server/sandbox/data.py`). It needs a local Postgres server; shell variables override `sandbox.env`, e.g. `DATABASE_NAME=budgit_sandbox_<name>` for a separate copy (the seed refuses names without the `budgit_sandbox` prefix). Connecting a new bank account opens Stripe's own window, so it doesn't work in the sandbox.

## Further Documentation

Read these when working in their area. Where they conflict with this file, this file wins.

- `client/DESIGN_SYSTEM.md` - Visual design system (palette, typography, spacing, component patterns); follow it for any UI change
- `server/MIGRATIONS.md` - Writing safe Alembic migrations and running them in production (via the Run Migrations workflow)
- `.claude/hooks/README.md` - Agent hooks: dependency setup on session start, lint and full test suites before every commit
- `plans/README.md` - Prioritized implementation plans with status. Local only: `.gitignore` excludes `*.md`, so plans exist only in checkouts where they were copied
