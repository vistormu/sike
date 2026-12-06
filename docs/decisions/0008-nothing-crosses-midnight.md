# 0008 nothing crosses midnight

date: 2026-10-15

## decision

a weekly placement or timed dated task starts and ends on the same day with `start < end` inside `00:00` to `24:00`. spans across midnight are refused.

## why

keeping every timed occurrence within one calendar day keeps the time core, week columns, overlap layout, and notifier simple.

## consequences

- `24:00` is valid only as an end time.
- a dated task spanning multiple days renders as chips in the day header lane, never as a timeline block.

## revisit

if overnight routines appear in real use and require two-column timeline rendering.
