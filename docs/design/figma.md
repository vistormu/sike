# figma

file: https://www.figma.com/design/2rJwAN4YgzPUdVfhfeLhN1/sike (`docs/decisions/0004-figma-first.md`).

## pages

| page | contents |
| --- | --- |
| Foundations | colors, type, spacing and strokes, elevation |
| Components | 17 components with variants and one-line rules, plus app icons |
| Screens | every screen as Desktop (1280x800) next to Phone (390x844), plus phone states |

screens: Week, Upcoming, Pending, Someday, Task (every week, on a date, pending), Who are you, Add person, Settings, and states (past open, pending empty, someday empty, undo, error, pending selected, date/time pickers, week on another day).

## style

neo-brutal: plain, sharp, colourful. no border radius anywhere. 2px ink border on every filled element, 1px line only for dividers.

## tokens

variable collections: `Palette` (hidden primitives), `Theme` (semantic aliases), `Size`. every variable's web code syntax is its css custom property name.

- ui colors: `--color-bg #F7F3EA`, `--color-surface #FFFFFF`, `--color-text #141414` (also `--color-border`), `--color-text-muted #6B6355`, `--color-divider #E4DCCB`, `--color-accent #F6DE8A`, `--color-danger #E5484D`.
- task / area colors (12 fixed palette roles, same lightness, ink text on all): `--task-lavender #C9B8F5`, `--task-sky #A9CBF2`, `--task-apricot #F8C08A`, `--task-coral #F4A3A0`, `--task-mint #A8E0C8`, `--task-lime #D4E69C`, `--task-pink #F5B5D3`, `--task-sand #E5D2B5`, `--task-aqua #9BE0E5`, `--task-periwinkle #B5C2F5`, `--task-peach #F7C6B0`, `--task-sage #B8D9B0`.
- type (Space Grotesk and Space Mono): `display` 32/36 bold -1%, `title` 20/24 bold, `body` 15/20 medium, `strong` 13/16 bold, `label` 11/14 bold uppercase +8%, `mono` 11/14.
- space: `--space-1..8` (4, 8, 12, 16, 24, 32). strokes: `--stroke-thick` 2, `--stroke-thin` 1.
- shadow: `shadow/raised` (`3px 3px 0` ink).

## rules

- accent (butter) means one thing: today, selected, or primary.
- selected task: tiles and blocks turn their fill butter; a row gets a butter plate with a 2px ink border behind it, 8px out to the sides so nothing moves. in a pending card, the plate spans the card width with top and bottom 2px ink rules only, overlapping the 1px row divider so both edges stay a crisp 2px with no 1px offset.
- pending uses cards: one per area, white, 2px ink border, colored band header (name and count in ink), rows without swatches.
- danger is used only for the now-line, near deadlines, delete, and error toasts.
- messages use the floating Toast component (`docs/decisions/0007-messages-are-toasts.md`).
- shadow appears only on the primary button of a view (+ New task, Save, + FAB). pressed state removes shadow and shifts 3px. parents must not clip it.
- buttons are 36px tall; icon buttons are 36px square (area delete buttons in settings are 48px square to match the swatch and field input height); date/time inputs and reminder amount inputs are 36px tall to match buttons and segments; the undo action target is 44px.
- task blocks on Week have a 28px minimum height so short tasks stay readable. on desktop, the hour range sits beneath the title when height allows (>= 46px) and is omitted on shorter blocks so the title is never crowded out. on phone (Wide), the hour range sits inline at the right end of the title line.
- times are 24h and dates are day-first, rendered by custom Date picker and Time picker popovers rather than native browser pickers. Time picker uses two 6-column grids of 36×36 square cells with 4px gaps: `Hour` (`00`–`23`, 4 rows) and `Minute` (`00`–`55` in 5-minute steps, 2 rows). when a start date or time is set, the End Date/Time pickers highlight the selected start date/time as a distinct reference (cream fill + 2px dashed ink border). typing still works (`18:30`, `1830`, `15/10`, `Oct 15`). dates format as `Thu, Oct 15` (compact `Oct 15` inside inline date inputs) with the year shown only when more than ~6 months away.
- task form schedule & notify: both `Every week` placements and `On a date` fields sit directly on `--color-bg` (no white wrapper box). `Every week` uses weekday segments + inline `[start] – [end]` 36px inputs + a 36×36 `+` icon button. `On a date` squashes `[start date] [time] – [end date] [time]` onto a single 36px row with no `All day` checkbox (blank time = untimed). both modes share a `Notify` section of 0..n 36px reminder rows (`[amount] [min|h|d|w] [mute] [×]`) + a 36×36 `+` icon button (no checkbox; `0` = at start; mute dims the row and suppresses ntfy).
- day head on the phone day picker: picked day uses the butter box; today, when another day is picked, keeps an ink border with no fill.
- settings save immediately on change with no Save button; clicking an area's swatch opens the 12-color palette picker; `+ Add area` appends a new area; `x` deletes an area if it has no tasks, or shows an error toast.
- breakpoint: phone layout (tab bar) below 768px, desktop layout (sidebar) from 768px (`md`).
- state changes never shift layout: inactive items that gain a border when active carry a transparent border when inactive.
- segmented controls sit inside one 2px bordered white box with no gap between segments.

## components (17)

Swatch, Button, Chip, Task block, Day head, Nav item, Tab item, Row, Field, Segment, Check, Tile, Group header, Area option, Toast, Date picker, Time picker, plus App icon (butter background, exported for pwa) and App icon clear (ring with no background, served at `/icons/logo.svg` for the homelab homepage).
