import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import {
  addDays,
  daysBetween,
  formatDate,
  instantToWall,
  isClockTime,
  isLocalDate,
  isoWeekday,
  offsetAt,
  wallToInstant,
  weekDates,
  weekStart,
} from "./time";

const TZ = "Europe/Madrid";
const HOUR = 3_600_000;

describe("civil dates", () => {
  test("validates dates and times", () => {
    expect(isLocalDate("2026-02-29")).toBe(false);
    expect(isLocalDate("2028-02-29")).toBe(true);
    expect(isLocalDate("2026-13-01")).toBe(false);
    expect(isClockTime("23:59")).toBe(true);
    expect(isClockTime("24:00")).toBe(false);
    expect(isClockTime("24:00", true)).toBe(true);
    expect(isClockTime("24:01", true)).toBe(false);
    expect(isClockTime("7:00")).toBe(false);
  });

  test("weeks start on monday", () => {
    expect(isoWeekday("2026-12-07")).toBe(1);
    expect(isoWeekday("2026-12-06")).toBe(7);
    expect(weekStart("2026-12-06")).toBe("2026-11-30");
    expect(weekDates("2026-12-02")).toEqual([
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "2026-12-03",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect(formatDate("2026-10-15")).toBe("Thu, Oct 15");
  });

  test("addDays and daysBetween agree", () => {
    const date = fc.date({ min: new Date("1990-01-01"), max: new Date("2090-01-01"), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));
    fc.assert(
      fc.property(date, fc.integer({ min: -2000, max: 2000 }), (d, n) => {
        const e = addDays(d, n);
        return isLocalDate(e) && daysBetween(d, e) === n && isoWeekday(e) === (((isoWeekday(d) - 1 + n) % 7) + 7) % 7 + 1;
      }),
    );
  });
});

describe("dst in Europe/Madrid", () => {
  test("a routine keeps its wall-clock time across dst", () => {
    // 2026-03-29 spring forward, 2026-10-25 fall back
    expect(wallToInstant("2026-03-28", 18 * 60, TZ)).toBe(Date.UTC(2026, 2, 28, 17));
    expect(wallToInstant("2026-03-30", 18 * 60, TZ)).toBe(Date.UTC(2026, 2, 30, 16));
    expect(wallToInstant("2026-10-24", 18 * 60, TZ)).toBe(Date.UTC(2026, 9, 24, 16));
    expect(wallToInstant("2026-10-26", 18 * 60, TZ)).toBe(Date.UTC(2026, 9, 26, 17));
  });

  test("a time in the spring gap maps to the end of the gap", () => {
    for (const m of [120, 150, 179]) {
      expect(instantToWall(wallToInstant("2026-03-29", m, TZ), TZ)).toEqual({ date: "2026-03-29", minutes: 180, time: "03:00" });
    }
  });

  test("wall -> instant never runs backwards within a day", () => {
    const date = fc.integer({ min: 0, max: 20000 }).map((n) => addDays("2000-01-01", n));
    fc.assert(
      fc.property(date, fc.integer({ min: 0, max: 1440 }), fc.integer({ min: 0, max: 1440 }), fc.constantFrom(TZ, "America/New_York", "Australia/Lord_Howe"), (d, a, b, tz) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        return wallToInstant(d, lo, tz) <= wallToInstant(d, hi, tz);
      }),
    );
  });

  test("a time in the autumn fold takes the first occurrence", () => {
    const t = wallToInstant("2026-10-25", 2 * 60 + 30, TZ);
    expect(t).toBe(Date.UTC(2026, 9, 25, 0, 30));
    expect(offsetAt(t, TZ)).toBe(2 * HOUR);
  });

  test("24:00 is the next midnight, and days around dst are 23 and 25 hours", () => {
    expect(wallToInstant("2026-03-29", 1440, TZ) - wallToInstant("2026-03-29", 0, TZ)).toBe(23 * HOUR);
    expect(wallToInstant("2026-10-25", 1440, TZ) - wallToInstant("2026-10-25", 0, TZ)).toBe(25 * HOUR);
    expect(wallToInstant("2026-12-06", 1440, TZ)).toBe(wallToInstant("2026-12-07", 0, TZ));
  });

  test("wall -> instant -> wall round-trips outside gaps", () => {
    const date = fc.date({ min: new Date("2000-01-01"), max: new Date("2060-01-01"), noInvalidDate: true }).map((d) => d.toISOString().slice(0, 10));
    fc.assert(
      fc.property(date, fc.integer({ min: 0, max: 1439 }), fc.constantFrom(TZ, "UTC", "America/New_York", "Australia/Lord_Howe"), (d, m, tz) => {
        const t = wallToInstant(d, m, tz);
        const back = instantToWall(t, tz);
        const inGap = back.date !== d || back.minutes !== m;
        // in a gap the wall time moves forward by at most the gap (<= 1h)
        if (inGap) return back.date === d && back.minutes > m && back.minutes - m <= 60;
        return true;
      }),
    );
  });

  test("instant -> wall -> instant round-trips (first occurrence in folds)", () => {
    fc.assert(
      fc.property(fc.integer({ min: Date.UTC(2000, 0, 1) / 60_000, max: Date.UTC(2060, 0, 1) / 60_000 }), (minute) => {
        const t = minute * 60_000;
        const w = instantToWall(t, TZ);
        const u = wallToInstant(w.date, w.minutes, TZ);
        return u === t || u === t - HOUR;
      }),
    );
  });
});
