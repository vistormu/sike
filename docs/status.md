# status

phase: v0.2.3 implemented, cross-vendor reviewed, and verified (`bun run check` 154/154 + Chromium E2E 76/76 + Playwright vs Figma PNGs); ready for owner commit, push, and `just release v0.2.3`.

## done

- go + htmx + sqlite v1 shipped through m33 (pilot fixes, headers, pending cards, area picker, closing toasts).
- migrated `AGENTS.md`, `CLAUDE.md`, `docs/spec.md`, `docs/technical-design.md`, `docs/design/figma.md`, `docs/decisions/0001..0008`, `docs/issues/0001..0008`, and `docs/runbooks/` to `~/piwa/hall` laws.
- updated figma (expanded fixed area palette to 12 colors, dropped Mood face and mood rows, moved Task block hour range inline with 28px min height, added area delete and `+ Add area` in Settings).
- owner approved updated figma frames (`Foundations`, `Components`, `Week`, `Settings`), `docs/spec.md`, and `docs/technical-design.md`, and confirmed removing go v1 files in place during m1.
- m1–m4 shipped and released (`v0.2.2` running on homelab; iOS input zoom + ntfy json + week block gaps + safe-area fixes committed through `4c2956b`).
- v0.2.3 contract & Figma approved (`docs/spec.md`, `docs/technical-design.md`, `docs/design/figma.md`, Figma file `2rJwAN4YgzPUdVfhfeLhN1`, reference PNGs cached in `.cache/figma/v0.2.3/`):
  - **Model & notifications**: replace task `notify`/`warn_amount`/`warn_unit`, placement `notify_start`/`notify_end`, and date `all_day` with task-level `reminders: Array<{amount: number, unit: WarnUnit, enabled: boolean}>` for both `weekly` and `date` (`amount = 0` fires at start, `amount > 0` fires at that lead time before start, `enabled = false` mutes without deleting; blank times on `date` = untimed/all-day, 09:00 anchor).
  - **Task form UI**: 36px date/time/reminder inputs; bare `Every week` schedule (no white box) with weekday segments + inline `[start] – [end]` + 36×36 `+` icon button; single-line `On a date` `[start date] [time] – [end date] [time]` with no `All day` checkbox; unified `NOTIFY` section with 0..n 36px rows (`[amount] [min|h|d|w] [mute] [×]`) + 36×36 `+` icon button (no checkbox).
  - **Pickers**: restore v1 6-column `Time picker` (`Hour` 00–23, `Minute` 00–55 in 5-min steps, 36×36 square cells with 4px gap, typing still works); End `Date picker` and End `Time picker` highlight selected Start date/time with cream fill (`--color-bg`) + 2px dashed ink border.
  - **Pending highlight**: selected card row plate overlaps the 1px `border-divider` so top and bottom strokes stay a crisp 2px with no 1px offset.
  - **Approved Figma nodes**: `75:223` (Time picker), `75:109` (Date picker), `91:2148` / `91:2078` (Task Every week Desktop/Phone), `36:893` / `36:1012` (Task On a date Desktop/Phone).

- v0.2.3 implementation complete (uncommitted, ready for release):
  - **Batch 1** (`writer-hard-codex` + `reviewer-claude`, 0 blocking): unified `reminders` model across `src/shared/`, `src/server/` (including idempotent live-DB migration from v0.2.2 with legacy `all_day` single-date preservation and strict reminder validation on read), `src/server/migrate-v1.ts`, `ntfy`, and `src/cli/index.ts`.
  - **Batch 2 + correction round** (`writer-standard` + `reviewer-codex`, all 12 findings resolved): updated `TaskForm`, 6-column `TimePicker` (264×312) and `DatePicker` (280×316) with dashed start reference + viewport clamping, `Pending` selected row 2px border fix (including first row under card header), legacy v0.2.2 IndexedDB/outbox migration, E2E coverage (`e2e/reminders.spec.ts`, `e2e/screenshots.spec.ts`), and desktop/mobile Playwright visual verification against `.cache/figma/v0.2.3/*.png`.

## open issues

- none.

## open notes

- settings follow the data model (name, emoji, ntfy topic). the m3 brief asked for a per-person timezone, which the model does not have (one `SIKE_TZ`); settle before adding one.
- sqlite schema migration: existing homelab DBs have `tasks(notify, warn_amount, warn_unit, all_day)` and `placements(notify_start, notify_end)`. ensure `openDb()` cleanly migrates existing DBs (add `reminders TEXT NOT NULL DEFAULT '[]'` on `tasks`, backfill existing `notify`/`warn_*`/`notify_start` into `reminders` where applicable, and keep sync/CLI clean).

## next

1. Owner review of the uncommitted diff (and optional check of `.cache/playwright/v0.2.3/*.png` vs `.cache/figma/v0.2.3/*.png`; note: `Area` grid in `TaskForm` uses 3 columns on desktop / 4 on phone per the dated Figma frames).
2. Before deploying `v0.2.3` to the homelab, run `sike backup <file>` — `openDb()` drops the old `notify`/`warn_*`/`all_day`/`notify_*` columns in place during live migration.
3. Commit, push, and run `just release v0.2.3`. (Note: Firefox failed to launch on this host during E2E; Chromium desktop + phone passed 76/76.)
