import { expect, test } from "bun:test";
import { MemoryStorage } from "./db";
import { createStore } from "./store";
import { SyncEngine } from "./sync";

async function setup() {
  const engine = new SyncEngine(new MemoryStorage(), async () => { throw new Error("offline"); });
  const store = createStore(engine);
  await store.boot();
  await store.createUser({ name: "person" });
  return { store, engine, area_id: store.getSnapshot().areas[0]!.id };
}

test("a live task blocks area deletion, a tombstone permits it", async () => {
  const { store, engine, area_id } = await setup();
  try {
    const id = await store.saveTask({ kind: "pending", name: "one", area_id });
    expect(await store.deleteArea(area_id)).toBeNull();
    expect(store.getSnapshot().toasts.at(-1)?.message).toContain("still has tasks");
    expect(store.getSnapshot().areas.some(a => a.id === area_id)).toBe(true);
    await store.deleteTask(id!);
    await store.deleteArea(area_id);
    expect(store.getSnapshot().areas.some(a => a.id === area_id)).toBe(false);
  } finally { engine.stop(); }
});

test("delete and undo restore a weekly task with its original placement", async () => {
  const { store, engine, area_id } = await setup();
  try {
    const id = await store.saveTask({ name: "routine", kind: "weekly", area_id },
      [{ weekdays: [1, 4], start_time: "09:00", end_time: "10:00" }]);
    const before = store.getSnapshot();
    expect(before.tasks).toHaveLength(1);
    expect(before.placements).toHaveLength(1);
    await store.deleteTask(id!);
    expect(store.getSnapshot().tasks).toHaveLength(0);
    expect(store.getSnapshot().placements).toHaveLength(0);
    await store.getSnapshot().toasts.at(-1)!.undo!();
    expect(store.getSnapshot().tasks).toEqual(before.tasks);
    expect(store.getSnapshot().placements).toEqual(before.placements);
  } finally { engine.stop(); }
});

test("pending order starts newest first and a move only renumbers its area and kind", async () => {
  const { store, engine, area_id } = await setup();
  try {
    const otherArea = store.getSnapshot().areas[1]!.id;
    const first = await store.saveTask({ name: "first", kind: "pending", area_id });
    const second = await store.saveTask({ name: "second", kind: "pending", area_id });
    await store.saveTask({ name: "other area", kind: "pending", area_id: otherArea });
    await store.saveTask({ name: "other kind", kind: "someday", area_id });
    const group = () => store.getSnapshot().tasks.filter(t => t.area_id === area_id && t.kind === "pending").map(t => t.id);
    const others = () => store.getSnapshot().tasks.filter(t => t.area_id !== area_id || t.kind !== "pending");
    const untouched = others();
    expect(group()).toEqual([second!, first!]);
    await store.reorderPending(first!, 0);
    expect(group()).toEqual([first!, second!]);
    expect(others()).toEqual(untouched);
  } finally { engine.stop(); }
});

test("creating and selecting profiles preserves seven independent default areas", async () => {
  const { store } = await setup();
  const first = store.getSnapshot();
  expect(first.areas.map(a => a.name)).toEqual(["Self", "Work", "Body", "Admin", "Home", "Social", "Fun"]);
  const secondId = await store.createUser({ name: "second" });
  expect(store.getSnapshot().activeUserId).toBe(secondId);
  expect(store.getSnapshot().areas).toHaveLength(7);
  expect(store.getSnapshot().areas.every(a => a.user_id === secondId)).toBe(true);
  await store.selectUser(first.activeUserId);
  expect(store.getSnapshot().areas).toEqual(first.areas);
});

test("task validation enforces placement rules before queueing changes", async () => {
  const { store, engine, area_id } = await setup();
  const weekly = { kind: "weekly" as const, area_id, name: "walk" };
  const slot = { weekdays: [1 as const], start_time: "08:00", end_time: "09:00" };
  const initial = engine.state.outbox;
  expect(await store.saveTask(weekly)).toBeNull();
  expect(await store.saveTask({ ...weekly, kind: "pending" }, [slot])).toBeNull();
  expect(engine.state.outbox).toEqual(initial);
  const id = (await store.saveTask(weekly, [slot]))!;
  const placement = store.getSnapshot().placements[0]!;
  const before = engine.state.outbox;
  expect(await store.saveTask({ ...weekly, id }, [placement, placement])).toBeNull();
  expect(store.getSnapshot().toasts[0]?.message).toContain("duplicate placement");
  expect(engine.state.outbox).toEqual(before);
  await store.saveTask({ ...weekly, id, kind: "pending" });
  expect(store.getSnapshot().placements).toEqual([]);
  expect(engine.state.outbox.at(-1)?.op).toEqual({ op: "del", table: "placements", id: placement.id });
});

test("undo reports an error when the deleted task's area is gone", async () => {
  const { store, area_id } = await setup();
  const id = await store.saveTask({ kind: "pending", name: "walk", area_id });
  await store.deleteTask(id!);
  const undo = store.getSnapshot().toasts[0]!.undo!;
  await store.deleteArea(area_id);
  await undo();
  expect(store.getSnapshot().tasks).toEqual([]);
  expect(store.getSnapshot().toasts[0]).toMatchObject({ kind: "error", message: "select a valid area" });
});

test("test notification flushes the edited topic first and reports offline failure", async () => {
  const calls: { url: string; body: any }[] = [];
  let online = false;
  const engine = new SyncEngine(new MemoryStorage(), async (url, init) => {
    calls.push({ url, body: JSON.parse(String(init.body)) });
    if (!online) throw new Error("offline");
    return Response.json({ rev: 1, changes: { users: [], areas: [], tasks: [], placements: [] }, rejected: [] });
  });
  const store = createStore(engine);
  const id = await store.createUser({ name: "person" });
  await store.updateUser({ ntfy_topic: "new-topic" });
  expect(await store.sendTestNotification()).toBeNull();
  expect(store.getSnapshot().toasts[0]?.kind).toBe("error");
  expect(calls.every(call => call.url === "/api/sync")).toBe(true);
  calls.length = 0;
  online = true;
  await store.sendTestNotification();
  expect(calls.map(call => call.url)).toEqual(["/api/sync", "/api/notify/test"]);
  expect(calls[0]?.body.ops.at(-1).fields).toEqual({ ntfy_topic: "new-topic" });
  expect(calls[1]?.body).toEqual({ user_id: id });
});

test("a cached task from before reminders reads with none and still saves", async () => {
  const { store, engine, area_id } = await setup();
  try {
    const { id: user_id } = store.getSnapshot().users[0]!;
    engine.state.records.tasks.set("p", { id: "p", user_id, area_id, name: "old", position: 0, kind: "date", start_date: "2026-12-10",
      start_time: null, end_date: null, end_time: null, all_day: false, notify: true, warn_amount: 1, warn_unit: "days",
      rev: 1, deleted: false } as never);
    engine.state.records.placements.set("q", { id: "q", task_id: "p", weekdays: [1], start_time: "09:00", end_time: "10:00",
      notify_start: true, notify_end: false, rev: 1, deleted: false } as never);
    store.showToast("refresh"); // publishes a fresh read
    const old = store.getSnapshot().tasks.find(t => t.id === "p")!;
    expect(old.reminders).toEqual([]);
    expect(Object.keys(old)).not.toContain("notify");
    expect(Object.keys(store.getSnapshot().placements[0]!)).not.toContain("notify_start");
    expect(await store.saveTask({ id: "p", name: "renamed", kind: "date", area_id, start_date: "2026-12-10", reminders: [] })).toBe("p");
    expect(store.getSnapshot().tasks.find(t => t.id === "p")!.name).toBe("renamed");
  } finally { engine.stop(); }
});

test("switching a weekly task with reminders to someday clears them", async () => {
  const { store, engine, area_id } = await setup();
  try {
    const id = await store.saveTask({ name: "gym", kind: "weekly", area_id, reminders: [{ amount: 10, unit: "minutes", enabled: true }] },
      [{ weekdays: [1], start_time: "18:00", end_time: "19:00" }]);
    expect(store.getSnapshot().tasks[0]!.reminders).toHaveLength(1);
    expect(await store.saveTask({ id: id!, name: "gym", kind: "someday", area_id, reminders: [] })).toBe(id);
    expect(store.getSnapshot().tasks[0]).toMatchObject({ kind: "someday", reminders: [] });
  } finally { engine.stop(); }
});
