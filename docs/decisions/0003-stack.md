# 0003 stack and offline sync

date: 2026-12-06

## decision

use the piwa offline-first planner stack: bun, hono, `bun:sqlite`, vite, preact (tsx), strict typescript, tailwind v4 with figma tokens, indexeddb with an outbox, `POST /api/sync`, and a pwa service worker.

## why

one typescript codebase shares domain rules, time core math, validation, and sync across client, server, and cli without drift while making every screen work offline.

## consequences

- all reads and writes hit local indexeddb first and sync asynchronously.
- terminal `sike op` commands route through the same server domain services and bump `rev`.

## revisit

if sike drops offline support or requires a non-browser client runtime.
