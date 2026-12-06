import { expect, test } from "bun:test";
import { buildWeek, DEFAULT_HOURS } from "../shared/occurrences";
import type { Placement, Task } from "../shared/types";
import { closeForm, formatRoute, openForm, parseRoute, pickedDay, withDay, type TabRoute } from "./lib/route";
import { blockBox, gridHeight, hourMarks, hoursPlacement, layoutBlocks, maxColumns, MIN_BLOCK_PX, nowTop } from "./lib/week";

const weekly = (id: string): Task => ({
  id, user_id: "u", area_id: "a", name: id, position: 0, kind: "weekly",
  start_date: null, start_time: null, end_date: null, end_time: null,
  all_day: false, notify: false, warn_amount: null, warn_unit: null,
});
const place = (task_id: string, start_time: string, end_time: string): Placement => ({
  id: `${task_id}-p`, task_id, weekdays: [1], start_time, end_time, notify_start: false, notify_end: false,
});

test("0004: a short task keeps a readable 28px block", () => {
  for (const [s, e] of [["09:00", "09:05"], ["09:00", "09:15"], ["09:00", "09:29"]] as const) {
    expect(blockBox(s, e, DEFAULT_HOURS).height).toBe(MIN_BLOCK_PX);
  }
  expect(blockBox("09:00", "09:30", DEFAULT_HOURS).height).toBe(28);
  expect(blockBox("09:00", "10:00", DEFAULT_HOURS)).toEqual({ top: 112, height: 56 });
});

test("0003: tasks past 21:00 extend the grid to 24:00 and stay inside it", () => {
  const tasks = [weekly("late"), weekly("short"), weekly("day")];
  const placements = [place("late", "21:30", "24:00"), place("short", "23:50", "24:00"), place("day", "09:00", "10:00")];
  const week = buildWeek({ tasks, placements }, "2026-12-07");
  expect(week.hours).toEqual({ start: 7, end: 24 });
  expect(hourMarks(week.hours).at(-1)).toBe(23);
  const height = gridHeight(week.hours);
  const monday = week.days[0]!;
  expect(monday.blocks).toHaveLength(3);
  for (const block of monday.blocks) {
    const box = blockBox(block.start_time!, block.end_time, week.hours);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.top + box.height).toBeLessThanOrEqual(height);
    expect(box.height).toBeGreaterThanOrEqual(MIN_BLOCK_PX);
  }
  const late = blockBox("21:30", "24:00", week.hours);
  expect(late.top + late.height).toBe(height);
  expect(late.height).toBe(2.5 * 56);
  expect(blockBox("23:50", "24:00", week.hours)).toEqual({ top: height - 28, height: 28 });
  expect(nowTop(23 * 60 + 59, week.hours)).toBeLessThan(height);
});

test("0004 + 0008: desktop shows the hours under the title only when tall enough, phone always inline", () => {
  expect(hoursPlacement(28, "desktop")).toBe("none");
  expect(hoursPlacement(45, "desktop")).toBe("none");
  expect(hoursPlacement(46, "desktop")).toBe("below");
  expect(hoursPlacement(blockBox("09:00", "10:00", DEFAULT_HOURS).height, "desktop")).toBe("below");
  expect(hoursPlacement(blockBox("09:00", "09:30", DEFAULT_HOURS).height, "desktop")).toBe("none");
  expect(hoursPlacement(28, "phone")).toBe("inline");
  expect(hoursPlacement(200, "phone")).toBe("inline");
});

test("0002: opening and leaving a form keeps the picked day", () => {
  const today = "2026-12-06";
  const start = parseRoute("/week") as TabRoute;
  expect(pickedDay(start, today)).toBe(today);
  const picked = withDay(start, "2026-12-09", today);
  expect(formatRoute(picked)).toBe("/week?day=2026-12-09");
  const editing = openForm(picked, "task-1");
  expect(formatRoute(editing)).toBe("/week/task/task-1?day=2026-12-09");
  const creating = openForm(picked, null);
  expect(formatRoute(creating)).toBe("/week/new?day=2026-12-09");
  for (const url of [formatRoute(editing), formatRoute(creating)]) {
    const [path, search] = url.split("?");
    const back = closeForm(parseRoute(path!, `?${search}`) as TabRoute);
    expect(pickedDay(back, today)).toBe("2026-12-09");
    expect(formatRoute(back)).toBe("/week?day=2026-12-09");
  }
  expect(withDay(picked, today, today).day).toBeNull();
});

test("routes parse the rest of the app", () => {
  expect(parseRoute("/")).toEqual({ screen: "week", day: null, form: null });
  expect(parseRoute("/pending/new")).toEqual({ screen: "pending", day: null, form: { id: null } });
  expect(parseRoute("/someday/task/x")).toEqual({ screen: "someday", day: null, form: { id: "x" } });
  expect(parseRoute("/week", "?day=nope")).toEqual({ screen: "week", day: null, form: null });
  expect(parseRoute("/settings")).toEqual({ screen: "settings" });
  expect(parseRoute("/who/new")).toEqual({ screen: "who", add: true });
  expect(parseRoute("/nowhere")).toEqual({ screen: "week", day: null, form: null });
});

test("late short blocks clamped at 24:00 get their own columns when their boxes overlap", () => {
  const hours = { start: 7, end: 24 };
  const boxes = layoutBlocks([
    { key: "a", start_time: "23:00", end_time: "23:35" },
    { key: "b", start_time: "23:50", end_time: "24:00" },
  ], hours);
  const a = boxes.find(b => b.key === "a")!;
  const b = boxes.find(b => b.key === "b")!;
  expect(b.top).toBe(gridHeight(hours) - MIN_BLOCK_PX);
  expect(b.top).toBeLessThan(a.top + a.height);
  expect(a.column).not.toBe(b.column);
  expect([a.columns, b.columns]).toEqual([2, 2]);
  expect(maxColumns(boxes)).toBe(2);
});

test("blocks that only touch on screen share a column", () => {
  const boxes = layoutBlocks([
    { key: "a", start_time: "09:00", end_time: "09:30" },
    { key: "b", start_time: "09:30", end_time: "10:00" },
  ], DEFAULT_HOURS);
  expect(boxes.map(b => [b.column, b.columns])).toEqual([[0, 1], [0, 1]]);
});

test("malformed task urls fall back to the tab", () => {
  expect(parseRoute("/week/task/%")).toEqual({ screen: "week", day: null, form: null });
  expect(parseRoute("/pending/task/%E0%A4%A")).toEqual({ screen: "pending", day: null, form: null });
  expect(parseRoute("/week/task/a%20b")).toEqual({ screen: "week", day: null, form: { id: "a b" } });
});
