# 0004 figma first

date: 2026-10-15

## decision

the design lives in figma (`docs/design/figma.md`). every visible feature or redesign is drawn in figma first, reviewed by the owner, and then implemented with css copying figma's token names and values.

## why

the neo-brutal design system is settled in figma and reviewed visually at pixel level on desktop and phone.

## consequences

- ui work pauses after figma updates until the owner approves the frames.
- visual changes are verified with playwright screenshots against approved figma frames.

## revisit

if figma and code drift; fix whichever side is wrong the same day.
