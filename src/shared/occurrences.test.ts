import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { buildWeek, dueNotifications, expandOccurrences, hourRange } from "./occurrences";
import { addDays, dateRange, isoWeekday, wallToInstant } from "./time";
import type { Placement, Task, User, Weekday } from "./types";

const TZ = "Europe/Madrid";
const user: User = { id: "u", name: "Ana", emoji: "🙂", ntfy_topic: "ana" };
const task = (id: string, over: Partial<Task> = {}): Task => ({
  id,
  user_id: "u",
  area_id: "a",
  name: id,
  position: 0,
  kind: "date",
  start_date: null,
  start_time: null,
  end_date: null,
  end_time: null,
  all_day: false,
  notify: false,
  warn_amount: null,
  warn_unit: null,
  ...over,
});
const placement = (id: string, task_id: string, over: Partial<Placement> = {}): Placement => ({
  id,
  task_id,
  weekdays: [1, 3],
  start_time: "18:00",
  end_time: "19:30",
  notify_start: false,
  notify_end: false,
  ...over,
});

describe("expansion", () => {
  const plan = {
    tasks: [
      task("gym", { kind: "weekly" }),
      task("dentist", { start_date: "2026-12-02", start_time: "10:00", end_date: "2026-12-02", end_time: "11:00" }),
      task("report", { end_date: "2026-12-03", end_time: "18:00" }),
      task("trip", { start_date: "2026-12-05", end_date: "2026-12-09" }),
      task("party", { start_date: "2026-12-04", end_date: "2026-12-04", all_day: true }),
      task("pending", { kind: "pending" }),
    ],
    placements: [placement("p1", "gym"), placement("orphan", "pending")],
  };

  test("weekly, timed, deadline, stretch and all-day occurrences land in their lanes", () => {
    const out = expandOccurrences(plan, "2026-11-30", "2026-12-06");
    const pick = (id: string) => out.filter((o) => o.task_id === id).map((o) => [o.date, o.lane, o.shape]);
    expect(pick("gym")).toEqual([
      ["2026-11-30", "timeline", "weekly"],
      ["2026-12-02", "timeline", "weekly"],
    ]);
    expect(pick("dentist")).toEqual([["2026-12-02", "timeline", "event"]]);
    expect(pick("report")).toEqual([["2026-12-03", "chip", "deadline"]]);
    expect(pick("trip")).toEqual([
      ["2026-12-05", "chip", "stretch"],
      ["2026-12-06", "chip", "stretch"],
    ]);
    expect(pick("party")).toEqual([["2026-12-04", "chip", "event"]]);
    expect(pick("pending")).toEqual([]);
  });

  test("a start-only deadline lands exactly like an end-only one", () => {
    const a = expandOccurrences({ tasks: [task("x", { start_date: "2026-12-03", start_time: "18:00" })], placements: [] }, "2026-12-01", "2026-12-07");
    const b = expandOccurrences({ tasks: [task("x", { end_date: "2026-12-03", end_time: "18:00" })], placements: [] }, "2026-12-01", "2026-12-07");
    expect(a).toEqual(b);
  });

  test("week view: hour range extends to fit and blocks nest", () => {
    const early = task("early", { kind: "weekly" });
    const view = buildWeek(
      {
        tasks: [...plan.tasks, early],
        placements: [...plan.placements, placement("p2", "early", { weekdays: [3], start_time: "06:15", end_time: "18:30" })],
      },
      "2026-12-02",
    );
    expect(view.hours).toEqual({ start: 6, end: 22 });
    const wed = view.days[2];
    expect(wed?.date).toBe("2026-12-02");
    expect(wed?.blocks.map((b) => [b.task_id, b.column, b.columns])).toEqual([
      ["early", 0, 2],
      ["dentist", 1, 2],
      ["gym", 1, 2],
    ]);
    expect(view.days[3]?.chips.map((c) => c.task_id)).toEqual(["report"]);
  });

  test("hour range defaults to 07-22 and rounds out to the hour", () => {
    expect(hourRange([])).toEqual({ start: 7, end: 22 });
    const late = expandOccurrences(
      { tasks: [task("t", { kind: "weekly" })], placements: [placement("p", "t", { weekdays: [1], start_time: "21:00", end_time: "23:10" })] },
      "2026-11-30",
      "2026-11-30",
    );
    expect(hourRange(late)).toEqual({ start: 7, end: 24 });
  });

  const weekdays = fc.uniqueArray(fc.integer({ min: 1, max: 7 }), { minLength: 1, maxLength: 7 }).map((d) => d.sort((a, b) => a - b) as Weekday[]);
  const day = fc.integer({ min: 0, max: 3000 }).map((n) => addDays("2024-01-01", n));

  test("property: weekly expansion hits exactly the matching weekdays", () => {
    fc.assert(
      fc.property(weekdays, day, fc.integer({ min: 0, max: 60 }), (wd, from, len) => {
        const to = addDays(from, len);
        const out = expandOccurrences({ tasks: [task("t", { kind: "weekly" })], placements: [placement("p", "t", { weekdays: wd })] }, from, to);
        const expected = dateRange(from, to).filter((d) => wd.includes(isoWeekday(d)));
        return JSON.stringify(out.map((o) => o.date)) === JSON.stringify(expected);
      }),
    );
  });

  test("property: expanding two adjacent ranges equals expanding their union", () => {
    const dated = fc
      .tuple(day, fc.integer({ min: 0, max: 10 }), fc.boolean())
      .map(([d, n, deadline]) => (deadline ? { end_date: d } : { start_date: d, end_date: addDays(d, n) }));
    fc.assert(
      fc.property(weekdays, fc.array(dated, { maxLength: 6 }), day, fc.integer({ min: 0, max: 30 }), fc.integer({ min: 0, max: 30 }), (wd, ds, from, a, b) => {
        const plan2 = {
          tasks: [task("w", { kind: "weekly" }), ...ds.map((d, i) => task(`d${i}`, d))],
          placements: [placement("p", "w", { weekdays: wd })],
        };
        const mid = addDays(from, a);
        const to = addDays(mid, b + 1);
        const whole = expandOccurrences(plan2, from, to);
        const split = [...expandOccurrences(plan2, from, mid), ...expandOccurrences(plan2, addDays(mid, 1), to)];
        return JSON.stringify(whole) === JSON.stringify(split);
      }),
    );
  });
});

describe("due notifications", () => {
  const at = (date: string, time: string) => wallToInstant(date, Number(time.slice(0, 2)) * 60 + Number(time.slice(3)), TZ);

  test("weekly start and end follow their toggles and keep wall-clock time across dst", () => {
    const plan = {
      users: [user],
      tasks: [task("Gym", { kind: "weekly" })],
      placements: [placement("p", "Gym", { weekdays: [1, 2, 3, 4, 5, 6, 7], notify_start: true, notify_end: true })],
    };
    for (const date of ["2026-03-28", "2026-03-29", "2026-03-30", "2026-10-25", "2026-10-26"]) {
      const due = dueNotifications(plan, at(date, "17:55"), at(date, "19:35"), TZ);
      expect(due.map((d) => [d.at, d.message])).toEqual([
        [at(date, "18:00"), "▶ Gym, until 19:30"],
        [at(date, "19:30"), "■ Gym ended"],
      ]);
    }
    const off = { ...plan, placements: [placement("p", "Gym", { weekdays: [1, 2, 3, 4, 5, 6, 7] })] };
    expect(dueNotifications(off, at("2026-12-07", "00:00"), at("2026-12-07", "23:59"), TZ)).toEqual([]);
  });

  test("dated starts notify at their time or 09:00 when untimed; deadlines warn at their lead time", () => {
    const plan = {
      users: [user],
      placements: [],
      tasks: [
        task("Dentist", { notify: true, start_date: "2026-12-10", start_time: "10:00", end_date: "2026-12-10", end_time: "11:00" }),
        task("Report", { notify: true, start_date: "2026-12-11", warn_amount: 2, warn_unit: "days" }),
        task("Taxes", { end_date: "2026-12-11", end_time: "18:00", warn_amount: 90, warn_unit: "minutes" }),
        task("Trip", { notify: true, start_date: "2026-12-12", end_date: "2026-12-14", warn_amount: 1, warn_unit: "weeks" }),
      ],
    };
    const due = dueNotifications(plan, at("2026-12-04", "00:00"), at("2026-12-14", "23:59"), TZ);
    expect(due.map((d) => [d.at, d.message])).toEqual([
      [at("2026-12-05", "09:00"), "⚑ Trip due in 1 week"],
      [at("2026-12-09", "09:00"), "⚑ Report due in 2 days"],
      [at("2026-12-10", "10:00"), "▶ Dentist, until 11:00"],
      [at("2026-12-11", "09:00"), "⚑ Report due today"],
      [at("2026-12-11", "16:30"), "⚑ Taxes due in 90 minutes"],
      [at("2026-12-12", "09:00"), "▶ Trip, until Mon, Dec 14"],
    ]);
  });

  test("a day-based warning across dst keeps the wall-clock time", () => {
    const plan = { users: [user], placements: [], tasks: [task("X", { end_date: "2026-03-30", end_time: "18:00", warn_amount: 2, warn_unit: "days" })] };
    const due = dueNotifications(plan, at("2026-03-28", "00:00"), at("2026-03-28", "23:59"), TZ);
    expect(due.map((d) => d.at)).toEqual([at("2026-03-28", "18:00")]);
  });

  test("a placement starting in the spring gap starts at the gap's end, before its end", () => {
    const plan = (start: string, end: string) => ({
      users: [user],
      tasks: [task("Swim", { kind: "weekly" })],
      placements: [placement("p", "Swim", { weekdays: [7], start_time: start, end_time: end, notify_start: true, notify_end: true })],
    });
    const day = [at("2026-03-29", "00:00"), at("2026-03-29", "23:59")] as const;
    const a = dueNotifications(plan("02:45", "03:15"), ...day, TZ);
    expect(a.map((d) => [d.at, d.message])).toEqual([
      [Date.UTC(2026, 2, 29, 1, 0), "▶ Swim, until 03:15"],
      [Date.UTC(2026, 2, 29, 1, 15), "■ Swim ended"],
    ]);
    const b = dueNotifications(plan("02:15", "02:45"), ...day, TZ);
    expect(b.map((d) => d.message)).toEqual(["▶ Swim, until 02:45", "■ Swim ended"]);
  });

  test("a broken stored warning does not stop other reminders", () => {
    const plan = {
      users: [user],
      placements: [],
      tasks: [
        task("Broken", { notify: true, end_date: "2026-12-10", warn_amount: 9_000_000_000_000, warn_unit: "days" }),
        task("Fine", { notify: true, end_date: "2026-12-10" }),
      ],
    };
    const due = dueNotifications(plan, at("2026-12-10", "00:00"), at("2026-12-10", "23:59"), TZ);
    expect(due.map((d) => d.message)).toEqual(["⚑ Broken due today", "⚑ Fine due today"]);
  });

  test("tasks of unknown users never notify", () => {
    const plan = { users: [], placements: [], tasks: [task("X", { notify: true, end_date: "2026-12-10" })] };
    expect(dueNotifications(plan, at("2026-12-10", "00:00"), at("2026-12-10", "23:59"), TZ)).toEqual([]);
  });
});
