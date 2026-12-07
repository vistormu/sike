# spec

a personal offline-first planner for two people. replaces a weekly timetable and reminders for deadlines, dated events, pending tasks, and wishes.

## principles

- plan forward, never track. no done state, no history, no stats. a task is done when it is deleted (`docs/decisions/0001-plan-never-track.md`).
- the weekly pattern is an intention, not a promise. no skipping occurrences.
- time is linear, one thing at a time. the week is the unit of repetition.
- a task lives in one place in time. its when decides its tab (`docs/decisions/0005-when-decides-the-tab.md`).
- minimal. as few concepts as possible, but not fewer. no hint text in the ui.

## model

each user is a separate world. nothing is shared.

- user: id, name, emoji, ntfy topic.
- area: id, user, name, color, position. a user can have as many areas as they like, created and edited in settings. each area picks a color from the fixed palette (colors may repeat across areas). deleting an area is refused while any task belongs to it.
- task: id, user, area, name, position, when. one task belongs to one area.
- when, exactly one:
  - `weekly`: 1..n placements (weekdays, start, end) and 0..n reminders (`amount` >= 0 where `0` = at start, `unit` in minutes/hours/days/weeks, `enabled` boolean). start and end are on the same day (`docs/decisions/0008-nothing-crosses-midnight.md`).
  - `date`: start? (date with optional time), end? (date with optional time), and 0..n reminders (`amount` >= 0 where `0` = at start, `unit` in minutes/hours/days/weeks, `enabled` boolean). a date without times is untimed (all-day). having only a start or only an end creates a deadline, and both behave the same. different start and end dates create a multi-day stretch.
  - `pending`: owed, no date. ordered manually within its area group.
  - `someday`: a wish.

times are wall-clock in `Europe/Madrid`. weeks start on monday. 24h clock. the ui is in english.

new users start with seven default areas: Self, Work, Body, Admin, Home, Social, Fun, editable or removable in settings.

## screens

nav: Week, Upcoming, Pending, Someday (desktop sidebar, phone tab bar). settings opens from the profile.

- week: real dates, opens on today. desktop shows 7 columns; phone shows one day with a day picker and swipe between days. weekly tasks show every week; timed dated tasks go on the timeline; untimed dated tasks (all-day, deadline, multi-day) go in the chip lane under the day head. overlap nests by time with no hierarchy. hour range is 07-22 by default and extends to fit anything in the visible week (`docs/decisions/0006-auto-hour-range.md`). opens scrolled to now. leaving a form opened from another day returns to that same day. every timed block stays readable regardless of duration (minimum 28px height); on desktop, the hour range sits beneath the title when vertical space allows and is omitted on short blocks; on phone, the hour range sits inline at the end of the title line.
- upcoming: dated tasks, nearest first, grouped by period. near deadlines in danger red. past items sit in a collapsed Past section.
- pending: area cards, newest first by default, drag to reorder within an area group.
- someday: colored tiles grouped by area.
- task form: name, area, When (`Every week`, `On a date`, `Pending`, `Someday`), and the fields of that mode. changing When moves the task. `+` presets When from the current tab. desktop opens as a side panel; phone opens full screen.
- delete: executes immediately with no confirmation modal, shows a ~5 s floating undo toast, and hides the `+` button while the toast is visible.
- who are you: profile picker remembered locally on the device, with an add person action and no passwords (`docs/decisions/0002-no-auth-tailscale-is-the-gate.md`).
- settings: name, emoji, areas (rename, pick color, add, delete), ntfy topic with send test, switch person.
- empty states: one muted line.

interaction is identical on every screen: a single tap selects a task in butter; tapping the selected task again (or double-clicking on desktop) opens the form. tapping elsewhere or pressing Escape deselects. no edit button. no dragging of blocks on Week in v1.

## notifications

- ntfy delivers every enabled reminder on weekly placements and dated tasks (`amount = 0` fires at start, `amount > 0` fires at that lead time before start; untimed dated tasks anchor at 09:00).
- notifications are informational only, for example `▶ Gym, until 19:30`.
