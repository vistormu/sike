# 0007 every message is a floating toast

date: 2026-10-15

## decision

every error, info, and undo message uses the single floating Toast component at the bottom of the viewport: info in ink auto-dismisses after ~3 s, undo after ~5 s, and error in danger stays until dismissed or replaced.

## why

one unified floating surface keeps feedback predictable and prevents validation messages from shifting form layout.

## consequences

- no inline field errors and no confirmation modals for delete.
- error messages stay one short sentence naming the problem.

## revisit

if a form needs to report errors on several fields simultaneously.
