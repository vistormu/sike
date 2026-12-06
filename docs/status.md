# status

phase: m4 complete (`bun run check` + 62/62 Chromium Playwright E2E passing, reviewed + correction round applied, not yet committed); next is owner commit, push, and `just release vX.Y.Z` (plus homelab `compose.yml` update on deploy).

## done

- go + htmx + sqlite v1 shipped through m33 (pilot fixes, headers, pending cards, area picker, closing toasts).
- migrated `AGENTS.md`, `CLAUDE.md`, `docs/spec.md`, `docs/technical-design.md`, `docs/design/figma.md`, `docs/decisions/0001..0008`, `docs/issues/0001..0008`, and `docs/runbooks/` to `~/piwa/hall` laws.
- updated figma (expanded fixed area palette to 12 colors, dropped Mood face and mood rows, moved Task block hour range inline with 28px min height, added area delete and `+ Add area` in Settings).
- owner approved updated figma frames (`Foundations`, `Components`, `Week`, `Settings`), `docs/spec.md`, and `docs/technical-design.md`, and confirmed removing go v1 files in place during m1.
- m1: removed go v1 files in place and scaffolded bun + hono + `bun:sqlite` + vite + preact + tailwind v4 + `bun run check` / `just check` gate (`writer-hard-codex`, reviewed `PASS` by `reviewer-claude`).
- m2: implemented shared domain layer (`src/shared/`: uncapped areas with 12 palette colors, symmetric start/end deadlines, no mood, DST-safe time core, overlap layout, `newUserOps` + `mergeChanges`/`applyLocal`), sqlite WAL store (`openDb()` with `foreign_keys` and `busy_timeout`, validated env parser), `POST /api/sync` (single `IMMEDIATE` transaction, per-op savepoints, batch weekly-placement invariant, tombstones, reset), SPA fallback + canonical static containment, ntfy minute ticker (`notifications_claimed` + `notifications_sent`, 10s timeout) + `POST /api/notify/test`, `sike` CLI (`serve`, `op ...`, `backup`, build-injected `--version`), split server/client tsconfigs, `bunfig.toml`, and pinned bun `1.4.5` (`writer-hard-claude`, reviewed by `reviewer-codex`, correction round applied; closed `0001`, `0005`, `0006`).
- m3: offline-first client (`src/client/`): indexeddb store + outbox + sync loop + service worker, and the preact ui (17 components in `components/`, screens in `screens/`, pure helpers in `lib/`). routes live in the url (`/week?day=`, `/<tab>/new`, `/<tab>/task/<id>`, `/settings`, `/who`). custom date and time pickers parse `18:30`, `1830`, `15/10`, `Oct 15`. week blocks are 28px minimum with hours under the title on desktop (>= 46px) and inline on phone. pending drags with mouse (4px) or touch (300ms hold), drops only inside its own card, and moves with Alt+ArrowUp/Down. review correction round applied. closed `0002`, `0003`, `0004`, `0007`, `0008`.
- m4: playwright e2e suite (`playwright.config.ts`, `e2e/` with 8 specs, ephemeral port + temp db per test, `sike op` verification, offline mode, desktop + phone screenshot capture) and figma visual verification + ui fidelity fixes across `src/client/`; bun multi-stage `Dockerfile` (`oven/bun:1.4.5`, non-root `bun` uid `1000`, `/sike` symlink, `/healthz` healthcheck), `.dockerignore`, `.github/workflows/image.yml`, `justfile` (`e2e` + docker/podman auto-detect in `image`), `sike migrate-v1 <from> <to>` + unit tests, and updated `docs/runbooks/deploy.md` & `restore.md` (`writer-standard`, reviewed by `reviewer-codex`, correction round applied).

## open issues

- none.

## open notes

- settings follow the data model (name, emoji, ntfy topic). the m3 brief asked for a per-person timezone, which the model does not have (one `SIKE_TZ`); settle before adding one.

## next

1. commit m4 changes, push `main`, and tag the release with `just release vX.Y.Z`.
2. on first v2 homelab deploy: follow `docs/runbooks/deploy.md` (run `sike migrate-v1` on the pre-upgrade backup, `chown -R 1000:1000 /opt/homelab/sike/data`, and drop the `/sike health` compose override in favor of `/healthz`).
3. run Firefox Playwright E2E on a Linux/CI host (Playwright Firefox 1572 fails to launch on this macOS host with `Could not find profile folder`).
