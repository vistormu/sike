import { expect, test } from "bun:test";
import { type DatedText, type PlacementText, readDated, readPlacements, readReminders } from "./lib/form";

const today = "2026-12-06";
const row = (start: string, end: string): PlacementText =>
  ({ key: "k", weekdays: [1], start, end });
const dated = (fields: Partial<DatedText> = {}): DatedText => ({
  start_date: "", start_time: "", end_date: "", end_time: "", ...fields,
});

test("weekly times parse typed text and keep placement ids", () => {
  const read = readPlacements([{ ...row("1830", "2400"), id: "p1" }]);
  expect(read).toEqual({ ok: true, value: [{ id: "p1", weekdays: [1], start_time: "18:30", end_time: "24:00" }] });
});

test("an emptied or invalid weekly time blocks save", () => {
  expect(readPlacements([row("", "10:00")])).toEqual({ ok: false, error: "every time needs a from and a to" });
  expect(readPlacements([row("09:00", " ")])).toEqual({ ok: false, error: "every time needs a from and a to" });
  expect(readPlacements([row("25:00", "10:00")])).toEqual({ ok: false, error: "from 25:00 is not a time" });
  expect(readPlacements([row("09:00", "nope")])).toEqual({ ok: false, error: "to nope is not a time" });
  expect(readPlacements([row("24:00", "24:00")]).ok).toBe(false);
});

test("dated fields parse typed dates and times; empty means none", () => {
  const read = readDated(dated({ start_date: "15/12", start_time: "1830", end_time: "19:30" }), today);
  expect(read).toEqual({ ok: true, value: {
    start_date: "2026-12-15", start_time: "18:30", end_date: "2026-12-15", end_time: "19:30",
  } });
  expect(readDated(dated({ end_date: "Thu, Dec 10" }), today)).toMatchObject({ ok: true, value: { start_date: null, end_date: "2026-12-10" } });
  // blank times mean untimed (all day).
  expect(readDated(dated({ start_date: "Dec 9", end_date: "Dec 9" }), today))
    .toMatchObject({ ok: true, value: { start_time: null, end_time: null } });
});

test("invalid dated text blocks save instead of reverting", () => {
  expect(readDated(dated({ start_date: "31/2" }), today)).toEqual({ ok: false, error: "start date 31/2 is not a date" });
  expect(readDated(dated({ start_date: "Dec 9", end_date: "soon" }), today)).toEqual({ ok: false, error: "end date soon is not a date" });
  expect(readDated(dated({ start_date: "Dec 9", start_time: "7pm" }), today)).toEqual({ ok: false, error: "start time 7pm is not a time" });
  expect(readDated(dated({ start_date: "Dec 9", end_time: "25:00" }), today)).toEqual({ ok: false, error: "end time 25:00 is not a time" });
  expect(readDated(dated({ start_time: "09:00" }), today)).toEqual({ ok: false, error: "a start time needs a start date" });
});

test("reminders parse whole amounts; blank is 0 and keeps mute and unit", () => {
  const r = (amount: string, enabled = true) => ({ key: "k", amount, unit: "hours" as const, enabled });
  expect(readReminders([r("2"), r("", false), r(" 30 ")])).toEqual({ ok: true, value: [
    { amount: 2, unit: "hours", enabled: true }, { amount: 0, unit: "hours", enabled: false }, { amount: 30, unit: "hours", enabled: true },
  ] });
  expect(readReminders([])).toEqual({ ok: true, value: [] });
  expect(readReminders([r("1.5")])).toEqual({ ok: false, error: "notify 1.5 is not a whole number" });
  expect(readReminders([r("-1")]).ok).toBe(false);
});
