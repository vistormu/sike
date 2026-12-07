# technical design

sike follows `/Users/vistor/piwa/hall/laws/webapps/` for an offline-first planner webapp running as a single homelab container (`docs/decisions/0003-stack.md`).

## stack

- runtime, server, and cli: bun, hono, `bun:sqlite` in wal mode.
- client: vite, preact (tsx), strict typescript, tailwind v4 with figma tokens in `@theme`.
- shared domain layer: one typescript module shared by client, server, and cli holding types, validation, time core expansion, overlap layout, and sync op application.
- assets: self-hosted Space Grotesk and Space Mono fonts, pwa icons, and dashboard logo served by the app with zero external network requests.
- no auth: tailscale is the gate; the active user id is stored locally on the device (`docs/decisions/0002-no-auth-tailscale-is-the-gate.md`).

## storage and offline sync

- client stores `users`, `areas`, `tasks`, `placements`, and `outbox` in indexeddb and requests `navigator.storage.persist()`.
- every client write generates uuids with `crypto.randomUUID()`, updates local indexeddb state, and appends idempotent `put {table, id, fields}` or `del {table, id}` ops to the outbox in the same indexeddb transaction.
- sync uses one endpoint: `POST /api/sync` taking `{since, ops}` and returning `{rev, changes, rejected, reset?}`.
- server applies incoming ops in order inside one sqlite transaction, bumping a monotonic `rev` counter on each write and stamping `rev` on affected rows.
- deletes are tombstones (`deleted = 1` with bumped `rev`). deleting an already deleted row succeeds.
- conflicts resolve as last write wins in server arrival order. invalid ops (such as deleting an area that still has live tasks) roll back to a savepoint, appear in `rejected`, and authoritative rows return in `changes` so the client converges.
- when `since > server_rev`, the server returns `reset: true` with all live rows so the client replaces its local store.
- client triggers sync on launch, shortly after local writes, on `online`, on visibility change, and periodically while visible. failed syncs stay silent in the outbox and show only through a subtle sync indicator.
- pwa service worker precaches the app shell under a build-versioned cache name, activates on next launch, and uses a no-op unregistering worker in dev mode.

## time core

- weekly placements store wall-clock weekday and `HH:MM` times; dated tasks store local dates and optional `HH:MM` times in `SIKE_TZ` (default `Europe/Madrid`). a routine at wednesday 18:00 stays at 18:00 across dst.
- the shared time core expands weekly placements, dated tasks, and deadlines into concrete occurrences for any date range. Week, Upcoming, and the ntfy scheduler all read from it.
- Week hour range defaults to 07-22 and extends to fit the earliest start and latest end in the visible week, rounded to the hour (`docs/decisions/0006-auto-hour-range.md`).

## notifications

- server env vars: `SIKE_DB` (default `sike.sqlite`), `PORT` (default `8090`), `HOST` (default `0.0.0.0`), `SIKE_STATIC_DIR` (default `./dist`), `SIKE_TZ` (default `Europe/Madrid`), `SIKE_NTFY_URL`, and `SIKE_NTFY_TOKEN`.
- a minute ticker in `sike serve` asks the time core for occurrences in the last 10 minutes, skips entries already in server-only `notifications_sent`, posts to ntfy with bearer `SIKE_NTFY_TOKEN`, and records each key only after a 2xx response. reminders live on `tasks` as `reminders` (JSON array of `{amount, unit, enabled}`, where `amount = 0` fires at start and `enabled = false` mutes the reminder) for both `weekly` and `date` tasks (placements hold weekdays and start/end times only; untimed dated tasks have no times and anchor at 09:00). rows older than a day are pruned.
- `POST /api/notify/test` sends one test notification to the user's configured ntfy topic.
- `notifications_sent` is server-only and never synced to clients.

## cli and domain services

- terminal `sike op ...` commands call the same server domain services so cli writes bump `rev` and reach phones on the next sync.
- commands:
  - `sike serve`: starts the http server and ntfy minute ticker.
  - `sike op user list|add|edit|rm`
  - `sike op area list|add|edit|rm`
  - `sike op task list|add|edit|rm|reorder`
  - `sike op placement list|add|rm`
  - `sike op week show [--date YYYY-MM-DD]`
  - `sike op notify tick [--dry-run] [--at YYYY-MM-DDTHH:MM]` and `sike op notify test`
  - `sike backup <file>`: takes a consistent snapshot via `VACUUM INTO`, refusing to overwrite an existing file.
  - `sike --version`: prints build version metadata.

## verification

- `bun run check` (wrapped by `just check`) is the single check gate:
  1. `tsc --noEmit` (strict typescript across shared, server, and client).
  2. `bun test` (domain unit tests, sqlite store tests on `:memory:`, `POST /api/sync` tests, ntfy ticker tests with mocked fetch, cli `op` tests).
  3. `fast-check` property tests for sync reconciliation, op idempotency, tombstones, resets, time core recurrence expansion, and overlap nesting.
  4. production client and server build.
- playwright e2e tests run against a fresh seeded server per test in chromium and firefox, verifying server state through `sike op` and exercising offline mode (`setOffline`).
- visual ui changes are verified against approved figma frames on desktop and mobile viewports per `/Users/vistor/piwa/hall/laws/multi-agent/0008_ui-figma-playwright.md`.

## homelab deployment

- single non-root container image with persistent sqlite database mounted at `/data`.
- `GET /healthz` verifies sqlite readiness for container health checks and gatus.
- dashboard logo served directly at `/icons/logo.svg`.
- container images published to ghcr on `v*` git tags; deploy and restore steps live in `docs/runbooks/`.
