# 0006 automatic week hour range

date: 2026-10-15

## decision

the week timeline shows 07-22 by default and extends automatically to fit the earliest start and latest end of anything in the visible week, rounded to the hour. it scrolls and opens at now.

## why

auto-fit handles early or late exceptions without adding a manual range setting.

## consequences

- tasks starting before 07:00 or ending after 22:00 expand the visible week's grid to cover them.

## revisit

if the 07-22 default window feels wrong in daily use.
