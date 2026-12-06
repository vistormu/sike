import { expect, test } from "bun:test";
import { type DatedText, type PlacementText, readDated, readPlacements } from "./lib/form";

const today = "2026-12-06";
const row = (start: string, end: string): PlacementText =>
  ({ key: "k", weekdays: [1], start, end, notify_start: false, notify_end: false });
const dated = (fields: Partial<DatedText> = {}): DatedText => ({
  start_date: "", start_time: "", end_date: "", end_time: "", all_day: false, notify: false, warn: "", warn_unit: "days", ...fields,
});

test("weekly times parse typed text and keep placement ids", () => {
  const read = readPlacements([{ ...row("1830", "2400"), id: "p1" }]);
  expect(read).toEqual({ ok: true, value: [{ id: "p1", weekdays: [1], start_time: "18:30", end_time: "24:00", notify_start: false, notify_end: false }] });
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
    all_day: false, notify: false, warn_amount: null, warn_unit: null,
  } });
  expect(readDated(dated({ end_date: "Thu, Dec 10" }), today)).toMatchObject({ ok: true, value: { start_date: null, end_date: "2026-12-10" } });
  expect(readDated(dated({ start_date: "Dec 9", start_time: "18:00", all_day: true }), today))
    .toMatchObject({ ok: true, value: { start_time: null, all_day: true } });
});

test("invalid dated text blocks save instead of reverting", () => {
  expect(readDated(dated({ start_date: "31/2" }), today)).toEqual({ ok: false, error: "start date 31/2 is not a date" });
  expect(readDated(dated({ start_date: "Dec 9", end_date: "soon" }), today)).toEqual({ ok: false, error: "end date soon is not a date" });
  expect(readDated(dated({ start_date: "Dec 9", start_time: "7pm" }), today)).toEqual({ ok: false, error: "start time 7pm is not a time" });
  expect(readDated(dated({ start_date: "Dec 9", end_time: "25:00" }), today)).toEqual({ ok: false, error: "end time 25:00 is not a time" });
  expect(readDated(dated({ start_time: "09:00" }), today)).toEqual({ ok: false, error: "a start time needs a start date" });
  expect(readDated(dated({ start_date: "Dec 9", warn: "1.5" }), today)).toEqual({ ok: false, error: "warn before must be a whole number" });
  expect(readDated(dated({ start_date: "Dec 9", warn: "2", warn_unit: "hours" }), today))
    .toMatchObject({ ok: true, value: { warn_amount: 2, warn_unit: "hours" } });
});
