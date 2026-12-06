import { expect, test } from "bun:test";
import type { Area, Task } from "../shared/types";
import { MemoryStorage } from "./db";
import { dropIndex, groupByArea, groupUpcoming, insideBox, keyMoveIndex, periodOf, previewOrder, upcomingItems } from "./lib/lists";
import { createStore } from "./store";
import { SyncEngine } from "./sync";

const task = (id: string, fields: Partial<Task> = {}): Task => ({
  id, user_id: "u", area_id: "a", name: id, position: 0, kind: "pending",
  start_date: null, start_time: null, end_date: null, end_time: null,
  all_day: false, notify: false, warn_amount: null, warn_unit: null, ...fields,
});

test("0007: the drop index counts sibling midpoints above the pointer", () => {
  const mids = [20, 60, 100];
  expect(dropIndex(mids, 0)).toBe(0);
  expect(dropIndex(mids, 21)).toBe(1);
  expect(dropIndex(mids, 99)).toBe(2);
  expect(dropIndex(mids, 500)).toBe(3);
  expect(dropIndex([], 10)).toBe(0);
});

test("0007: the preview order matches what reorderPending stores", async () => {
  const engine = new SyncEngine(new MemoryStorage(), async () => { throw new Error("offline"); });
  const store = createStore(engine);
  try {
    await store.boot();
    await store.createUser({ name: "person" });
    const [a, b] = store.getSnapshot().areas;
    const ids: string[] = [];
    for (const name of ["c", "b", "a"]) ids.push((await store.saveTask({ name, kind: "pending", area_id: a!.id }))!);
    await store.saveTask({ name: "other", kind: "pending", area_id: b!.id });
    const shown = () => groupByArea(store.getSnapshot().areas, store.getSnapshot().tasks, "pending");
    expect(shown()[0]!.tasks.map(t => t.name)).toEqual(["a", "b", "c"]);
    // drag "a" below "c": the siblings b, c have midpoints 60, 100; drop at y 120
    const index = dropIndex([60, 100], 120);
    const preview = previewOrder(shown()[0]!.tasks, ids[2]!, index).map(t => t.name);
    await store.reorderPending(ids[2]!, index);
    expect(shown()[0]!.tasks.map(t => t.name)).toEqual(preview);
    expect(preview).toEqual(["b", "c", "a"]);
    expect(shown()[1]!.tasks.map(t => t.name)).toEqual(["other"]);
  } finally { engine.stop(); }
});

test("pending and someday group by area in area order", () => {
  const areas: Area[] = [
    { id: "a", user_id: "u", name: "A", color: "sky", position: 1 },
    { id: "b", user_id: "u", name: "B", color: "mint", position: 0 },
  ];
  const tasks = [task("1", { area_id: "a", position: 2 }), task("2", { area_id: "a", position: 1 }), task("3", { area_id: "b", kind: "someday" })];
  expect(groupByArea(areas, tasks, "pending").map(g => [g.area.id, g.tasks.map(t => t.id)])).toEqual([["a", ["2", "1"]]]);
  expect(groupByArea(areas, tasks, "someday").map(g => g.area.id)).toEqual(["b"]);
});

test("upcoming sorts nearest first, flags near deadlines, and collapses past", () => {
  const today = "2026-12-07"; // monday
  const tasks = [
    task("later", { kind: "date", start_date: "2027-02-01" }),
    task("due", { kind: "date", end_date: "2026-12-08", end_time: "12:00" }),
    task("event", { kind: "date", start_date: "2026-12-07", start_time: "10:00", end_date: "2026-12-07", end_time: "11:00" }),
    task("gone", { kind: "date", start_date: "2026-12-01" }),
    task("trip", { kind: "date", start_date: "2026-12-05", end_date: "2026-12-09" }),
    task("next", { kind: "date", start_date: "2026-12-15" }),
  ];
  const items = upcomingItems(tasks, today);
  expect(items.map(i => i.task.id)).toEqual(["gone", "trip", "event", "due", "next", "later"]);
  expect(items.find(i => i.task.id === "due")!.near).toBe(true);
  expect(items.find(i => i.task.id === "later")!.near).toBe(false);
  const { past, groups } = groupUpcoming(items, today);
  expect(past.map(i => i.task.id)).toEqual(["gone"]);
  expect(groups.map(g => g.label)).toEqual(["Today", "Tomorrow", "Next week", "February 2027"]);
  expect(periodOf("2026-12-10", today)).toBe("This week");
  expect(periodOf("2026-12-28", today)).toBe("December");
});

test("0007: drops outside the source card are refused, keyboard moves stay in the group", () => {
  const card = { left: 10, top: 100, right: 300, bottom: 400 };
  expect(insideBox(card, 10, 100)).toBe(true);
  expect(insideBox(card, 150, 250)).toBe(true);
  expect(insideBox(card, 150, 401)).toBe(false);
  expect(insideBox(card, 9, 250)).toBe(false);
  expect(keyMoveIndex(0, 3, "ArrowUp")).toBeNull();
  expect(keyMoveIndex(1, 3, "ArrowUp")).toBe(0);
  expect(keyMoveIndex(1, 3, "ArrowDown")).toBe(2);
  expect(keyMoveIndex(2, 3, "ArrowDown")).toBeNull();
  expect(keyMoveIndex(1, 3, "Enter")).toBeNull();
});
