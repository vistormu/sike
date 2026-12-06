# status

phase: docs migrated to piwa/hall laws and figma updated for pre-migration review; ready to start the bun/hono/preact/indexeddb stack migration once figma is approved.

## done

- go + htmx + sqlite v1 shipped through m33 (pilot fixes, headers, pending cards, area picker, closing toasts).
- migrated `AGENTS.md`, `CLAUDE.md`, `docs/spec.md`, `docs/technical-design.md`, `docs/design/figma.md`, `docs/decisions/0001..0008`, `docs/issues/0001..0008`, and `docs/runbooks/` to `~/piwa/hall` laws.
- updated figma (expanded fixed area palette to 12 colors, dropped Mood face and mood rows, moved Task block hour range inline with 28px min height, added area delete and `+ Add area` in Settings).

## open issues

- `0001`, `0002`, `0003`, `0004`, `0005`, `0006`, `0007`, `0008` in `docs/issues/`.

## next

1. owner reviews updated figma frames (`Foundations`, `Components`, `Week`, `Settings`) and confirms `docs/spec.md` and `docs/technical-design.md`.
2. scaffold the bun + hono + `bun:sqlite` + vite + preact + tailwind v4 app and `bun run check` gate (`0001_stack.md`, `0003_verification.md`).
3. implement shared domain layer (uncapped areas, symmetric start/end deadlines, no mood, time core, overlap layout), sqlite wal store, `POST /api/sync`, ntfy minute ticker, and `sike op` / `serve` / `backup` / `--version` cli (closing `0001`, `0005`, `0006`).
4. build offline-first preact ui (indexeddb + outbox + sync loop + pwa service worker) with Week fixes and Pending drag-to-reorder (closing `0002`, `0003`, `0004`, `0007`, `0008`).
5. run desktop and phone playwright e2e + figma visual checks, update homelab container packaging, and tag the release.
