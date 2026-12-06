# status

phase: m1 complete and reviewed (pass); ready to commit m1 and start m2 (domain, sqlite store, `/api/sync`, ntfy, cli) in a fresh orchestrator session.

## done

- go + htmx + sqlite v1 shipped through m33 (pilot fixes, headers, pending cards, area picker, closing toasts).
- migrated `AGENTS.md`, `CLAUDE.md`, `docs/spec.md`, `docs/technical-design.md`, `docs/design/figma.md`, `docs/decisions/0001..0008`, `docs/issues/0001..0008`, and `docs/runbooks/` to `~/piwa/hall` laws.
- updated figma (expanded fixed area palette to 12 colors, dropped Mood face and mood rows, moved Task block hour range inline with 28px min height, added area delete and `+ Add area` in Settings).
- owner approved updated figma frames (`Foundations`, `Components`, `Week`, `Settings`), `docs/spec.md`, and `docs/technical-design.md`, and confirmed removing go v1 files in place during m1.
- m1: removed go v1 files in place and scaffolded bun + hono + `bun:sqlite` + vite + preact + tailwind v4 + `bun run check` / `just check` gate (`writer-hard-codex`, reviewed `PASS` by `reviewer-claude`).

## open issues

- `0001`, `0002`, `0003`, `0004`, `0005`, `0006`, `0007`, `0008` in `docs/issues/`.

## next

1. m2: implement shared domain layer (uncapped areas, symmetric start/end deadlines, no mood, time core, overlap layout), sqlite wal store (`openDb()` with `foreign_keys`, `busy_timeout`, validated env parser), `POST /api/sync`, SPA fallback + absolute static root, ntfy minute ticker, and `sike op` / `serve` / `backup` / `--version` (build-injected) cli (closing `0001`, `0005`, `0006`). Also split client/server tsconfigs, add `bunfig.toml` `[test] root = "src"`, and pin bun version.
2. m3: build offline-first preact ui (indexeddb + outbox + sync loop + pwa service worker, widen tailwind `@source` if shared UI exists) with Week fixes and Pending drag-to-reorder (closing `0002`, `0003`, `0004`, `0007`, `0008`).
3. m4: run desktop and phone playwright e2e + figma visual checks, rewrite `Dockerfile` and `just image` / release packaging for bun, and tag the release.
