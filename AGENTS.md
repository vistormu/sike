# sike

sike is toki pona for circle, cycle: the week that repeats. a personal offline-first planner for two people: routines, dated things, pending things and wishes, placed in a week.

vibecoded: agents write all code and the owner directs.

## laws and rulebooks

read only the files that apply to your role and task:
- webapp laws: `/Users/vistor/piwa/hall/laws/webapps/0000_index.md` (`0001_stack.md`, `0002_offline-and-sync.md`, `0003_verification.md`, `0004_homelab.md`, `0005_design.md`)
- multi-agent laws: `/Users/vistor/piwa/hall/laws/multi-agent/0000_index.md`
- rulebooks: `/Users/vistor/piwa/hall/rulebooks/docs.md`, `/Users/vistor/piwa/hall/rulebooks/repos.md`, `/Users/vistor/piwa/hall/rulebooks/web.md`, `/Users/vistor/piwa/hall/rulebooks/issues.md`, `/Users/vistor/piwa/hall/rulebooks/copy.md`

## where things are

- `docs/status.md`: where the repo is, open issues by number, and what is next. start every session here and with `git status`.
- `docs/spec.md`: product contract, domain model, rules, screens, and notifications.
- `docs/technical-design.md`: stack, offline sync, time core, ntfy notifications, cli `op` commands, verification, and homelab packaging.
- `docs/design/figma.md`: the figma file, tokens, components, and visual rules.
- `docs/decisions/`: settled product and technical decisions, one file each. read the relevant one before changing something that looks wrong.
- `docs/issues/`: what the owner wants improved, one file each. start on an issue only when asked.
- `docs/runbooks/`: deploy and restore steps for the homelab.

## how we work

- contract first: settle `docs/spec.md`, `docs/technical-design.md`, and open decisions before writing application code.
- figma first: every screen, component, and visible ui change starts in figma and waits for owner review before ui code is written (`docs/decisions/0004-figma-first.md`).
- backend first: every feature is usable through the cli (`sike op ...`) before it gets ui.
- offline is not a mode: every screen reads and writes indexeddb and syncs through `POST /api/sync`.
- check gate: `bun run check` (wrapped by `just check`: typecheck, unit and property tests, production build) must pass before any task or milestone is done.
- visual checks: run playwright desktop and mobile checks against approved figma frames on tasks that touch layout, styling, or visible controls.
- scope figma mcp to project-local config (`.mcp.json` or `.codex/config.toml`) and keep it off on backend, domain, and non-visual tasks.
- minimal: as few concepts, tokens, and components as possible, with no helper or hint text in the ui.
- never commit or push unless the owner asks. finish with a summary of what changed and the files to commit.
- no auto-memory: `docs/` and `AGENTS.md` are the only source of truth.
