import { describe, expect, test } from "bun:test";
import { AREA_COLORS, DEFAULT_AREAS, type Task } from "./types";
import { datedShape, validateArea, validatePlacement, validateTask, validateUser } from "./validate";

const task = (over: Partial<Task> = {}): Task => ({
  id: "t",
  user_id: "u",
  area_id: "a",
  name: "Report",
  position: 0,
  kind: "date",
  start_date: null,
  start_time: null,
  end_date: null,
  end_time: null,
  reminders: [],
  ...over,
});

const ok = (t: Partial<Task>) => expect(validateTask(task(t)).ok).toBe(true);
const bad = (t: Partial<Task>, reason?: string) => {
  const r = validateTask(task(t));
  expect(r.ok).toBe(false);
  if (reason && !r.ok) expect(r.error).toContain(reason);
};

describe("deadlines", () => {
  test("only a start and only an end both make a deadline that behaves the same", () => {
    const s = task({ start_date: "2026-12-10", start_time: "18:00" });
    const e = task({ end_date: "2026-12-10", end_time: "18:00" });
    expect(validateTask(s).ok).toBe(true);
    expect(validateTask(e).ok).toBe(true);
    expect(datedShape(s)).toEqual({ shape: "deadline", date: "2026-12-10", time: "18:00" });
    expect(datedShape(e)).toEqual(datedShape(s));
    ok({ start_date: "2026-12-10" });
    ok({ end_date: "2026-12-10" });
    expect(datedShape(task({ start_date: "2026-12-10" }))).toEqual(datedShape(task({ end_date: "2026-12-10" })));
  });

  test("a dated task needs a date and times need their date", () => {
    bad({}, "start or an end");
    bad({ start_time: "10:00", end_date: "2026-12-10" }, "start_time needs");
    bad({ end_time: "10:00", start_date: "2026-12-10" }, "end_time needs");
  });

  test("weekly and dated tasks accept zero and muted reminders", () => {
    const reminders: Task["reminders"] = [{ amount: 0, unit: "hours", enabled: true }, { amount: 52, unit: "weeks", enabled: false }];
    ok({ kind: "weekly", reminders });
    ok({ end_date: "2026-12-10", reminders });
    const row = reminders[0];
    for (const invalid of [null, {}, [null], [{ ...row, amount: -1 }], [{ ...row, amount: 1.5 }],
      [{ ...row, unit: "months" }], [{ ...row, amount: 53, unit: "weeks" }], [{ ...row, enabled: 0 }],
      [{ ...row, extra: true }], [{ amount: 0, unit: "minutes" }]]) {
      expect(validateTask({ ...task({ kind: "weekly" }), reminders: invalid }).ok).toBe(false);
    }
  });
});

describe("spans and midnight", () => {
  test("multi-day stretches are untimed and ordered", () => {
    ok({ start_date: "2026-12-10", end_date: "2026-12-12" });
    expect(datedShape(task({ start_date: "2026-12-10", end_date: "2026-12-12" }))?.shape).toBe("stretch");
    bad({ start_date: "2026-12-12", end_date: "2026-12-10" }, "after");
    bad({ start_date: "2026-12-10", start_time: "22:00", end_date: "2026-12-11", end_time: "02:00" }, "midnight");
  });

  test("same-day timed spans start before they end, up to 24:00", () => {
    ok({ start_date: "2026-12-10", start_time: "18:00", end_date: "2026-12-10", end_time: "19:30" });
    ok({ start_date: "2026-12-10", start_time: "23:00", end_date: "2026-12-10", end_time: "24:00" });
    bad({ start_date: "2026-12-10", start_time: "19:30", end_date: "2026-12-10", end_time: "18:00" }, "midnight");
    bad({ start_date: "2026-12-10", start_time: "18:00", end_date: "2026-12-10", end_time: "18:00" });
    bad({ start_date: "2026-12-10", start_time: "24:00" });
    bad({ start_date: "2026-12-10", start_time: "25:00" });
    bad({ start_date: "2026-12-10", end_date: "2026-12-10", end_time: "18:00" }, "needs both");
    bad({ start_date: "2026-12-10", start_time: "18:00", end_date: "2026-12-10" }, "needs both");
    ok({ start_date: "2026-12-10", start_time: "18:00" }); // a deadline, not a timed event
  });

  test("all-day tasks have no times", () => {
    ok({ start_date: "2026-12-10" });
    expect(validateTask({ ...task({ start_date: "2026-12-10" }), all_day: true }).ok).toBe(false);
  });

  test("placements: same day, sorted unique weekdays", () => {
    const p = { id: "p", task_id: "t", weekdays: [1, 3], start_time: "18:00", end_time: "19:30" };
    expect(validatePlacement(p).ok).toBe(true);
    expect(validatePlacement({ ...p, end_time: "24:00" }).ok).toBe(true);
    expect(validatePlacement({ ...p, start_time: "23:00", end_time: "01:00" }).ok).toBe(false);
    expect(validatePlacement({ ...p, start_time: "24:00" }).ok).toBe(false);
    for (const weekdays of [[], [3, 1], [1, 1], [0], [8], [1.5], ["1"]]) {
      expect(validatePlacement({ ...p, weekdays }).ok).toBe(false);
    }
  });
});

describe("kinds", () => {
  test("undated kinds carry no dates, notify or warnings", () => {
    for (const kind of ["weekly", "pending", "someday"] as const) {
      ok({ kind });
      bad({ kind, start_date: "2026-12-10" });
      if (kind !== "weekly") bad({ kind, reminders: [{ amount: 0, unit: "minutes", enabled: false }] });
    }
  });

  test("there is no mood record and unknown fields are refused", () => {
    expect(validateTask({ ...task({ end_date: "2026-12-10" }), mood: "happy" }).ok).toBe(false);
    expect(validateUser({ id: "u", name: "Ana", emoji: "🙂", ntfy_topic: "", mood: 3 }).ok).toBe(false);
  });
});

describe("areas", () => {
  test("12 palette colors, any of which may repeat", () => {
    expect(AREA_COLORS).toHaveLength(12);
    for (const color of AREA_COLORS) {
      expect(validateArea({ id: "a", user_id: "u", name: "X", color, position: 99 }).ok).toBe(true);
    }
    expect(validateArea({ id: "a", user_id: "u", name: "X", color: "red", position: 0 }).ok).toBe(false);
  });

  test("seven default areas", () => {
    expect(DEFAULT_AREAS.map((a) => a.name)).toEqual(["Self", "Work", "Body", "Admin", "Home", "Social", "Fun"]);
  });

  test("users validate topics", () => {
    expect(validateUser({ id: "u", name: "Ana", emoji: "🙂", ntfy_topic: "ana-123" }).ok).toBe(true);
    expect(validateUser({ id: "u", name: "Ana", emoji: "🙂", ntfy_topic: "a/b" }).ok).toBe(false);
    expect(validateUser({ id: "u", name: " ", emoji: "🙂", ntfy_topic: "" }).ok).toBe(false);
  });
});
