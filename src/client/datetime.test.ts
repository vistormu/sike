import { expect, test } from "bun:test";
import { monthGrid, parseDate, parseTime, shiftMonth, showDate } from "./lib/datetime";

test("times parse as 24h with or without a colon", () => {
  expect(parseTime("18:30")).toBe("18:30");
  expect(parseTime("1830")).toBe("18:30");
  expect(parseTime("930")).toBe("09:30");
  expect(parseTime("9")).toBe("09:00");
  expect(parseTime(" 7.05 ")).toBe("07:05");
  expect(parseTime("18h30")).toBe("18:30");
  expect(parseTime("0000")).toBe("00:00");
});

test("bad times are refused and 24:00 is only an end", () => {
  for (const bad of ["", "25:00", "18:60", "abc", "18:3", "12345", "6pm"]) expect(parseTime(bad)).toBeNull();
  expect(parseTime("24:00")).toBeNull();
  expect(parseTime("24:00", true)).toBe("24:00");
  expect(parseTime("2400", true)).toBe("24:00");
  expect(parseTime("24:30", true)).toBeNull();
});

test("dates parse day-first and by month name", () => {
  const today = "2026-10-01";
  expect(parseDate("15/10", today)).toBe("2026-10-15");
  expect(parseDate("15.10", today)).toBe("2026-10-15");
  expect(parseDate("15/10/2027", today)).toBe("2027-10-15");
  expect(parseDate("15/10/27", today)).toBe("2027-10-15");
  expect(parseDate("Oct 15", today)).toBe("2026-10-15");
  expect(parseDate("october 15", today)).toBe("2026-10-15");
  expect(parseDate("15 Oct", today)).toBe("2026-10-15");
  expect(parseDate("Thu, Oct 15", today)).toBe("2026-10-15");
  expect(parseDate("Fri, Oct 15, 2027", today)).toBe("2027-10-15");
  expect(parseDate("2027-01-02", today)).toBe("2027-01-02");
  expect(parseDate("today", today)).toBe(today);
  expect(parseDate("tomorrow", today)).toBe("2026-10-02");
});

test("a date without a year takes the nearest one", () => {
  expect(parseDate("5/1", "2026-12-06")).toBe("2027-01-05");
  expect(parseDate("Nov 20", "2026-12-06")).toBe("2026-11-20");
  expect(parseDate("Dec 20", "2027-01-10")).toBe("2026-12-20");
});

test("bad dates are refused", () => {
  for (const bad of ["", "31/2", "32/1", "1/13", "Foo 3", "15/10/1", "Oct"]) expect(parseDate(bad, "2026-10-01")).toBeNull();
});

test("dates format as Thu, Oct 15 with the year only past ~6 months", () => {
  expect(showDate("2026-10-15", "2026-10-01")).toBe("Thu, Oct 15");
  expect(showDate("2027-03-31", "2026-10-15")).toBe("Wed, Mar 31");
  expect(showDate("2027-10-15", "2026-10-01")).toBe("Fri, Oct 15, 2027");
  expect(showDate("2025-10-15", "2026-10-01")).toBe("Wed, Oct 15, 2025");
});

test("the month grid starts on monday and spans six weeks", () => {
  const grid = monthGrid("2026-10-15");
  expect(grid).toHaveLength(42);
  expect(grid[0]).toBe("2026-09-28");
  expect(grid).toContain("2026-10-31");
  expect(shiftMonth("2026-12-01", 1)).toBe("2027-01-01");
  expect(shiftMonth("2026-01-01", -1)).toBe("2025-12-01");
});

test("showDate drops the weekday when compact", () => {
  expect(showDate("2026-12-10", "2026-12-07", true)).toBe("Dec 10");
  expect(showDate("2027-12-10", "2026-12-07", true)).toBe("Dec 10, 2027");
});
