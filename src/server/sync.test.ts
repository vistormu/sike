import type { Database } from "bun:sqlite";
import { afterAll, afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import fc from "fast-check";
import { emptyStore, liveRows, mergeChanges, newUserOps, type SyncOp, type SyncStore } from "../shared/sync";
import { AREA_COLORS, type Reminder, TABLES } from "../shared/types";
import { currentRev, getRow, liveChanges, openDb } from "./db";
import * as svc from "./services";
import { applyOps, parseSyncRequest, sync } from "./sync";

let db: Database;
const tmp = mkdtempSync(join(tmpdir(), "sike-sync-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
beforeEach(() => {
  db = openDb(":memory:");
});
afterEach(() => db.close());

const put = (table: SyncOp["table"], id: string, fields: object): SyncOp => ({ op: "put", table, id, fields }) as SyncOp;
const del = (table: SyncOp["table"], id: string): SyncOp => ({ op: "del", table, id });

function seed() {
  const ops: SyncOp[] = [
    put("users", "u1", { name: "Ana" }),
    put("areas", "a1", { user_id: "u1", name: "Body", color: "apricot", position: 0 }),
    put("tasks", "t1", { user_id: "u1", area_id: "a1", name: "Gym", kind: "weekly" }),
    put("placements", "p1", { task_id: "t1", weekdays: [1, 3], start_time: "18:00", end_time: "19:30" }),
  ];
  return sync(db, { since: 0, ops });
}

describe("store", () => {
  test("openDb sets wal, foreign keys and busy timeout", () => {
    const file = join(tmp, "a.sqlite");
    const d = openDb(file);
    expect(d.query<{ journal_mode: string }, []>("PRAGMA journal_mode").get()?.journal_mode).toBe("wal");
    expect(d.query<{ foreign_keys: number }, []>("PRAGMA foreign_keys").get()?.foreign_keys).toBe(1);
    expect(d.query<{ timeout: number }, []>("PRAGMA busy_timeout").get()?.timeout).toBe(5000);
    const tables = d.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name").all().map((r) => r.name);
    expect(tables).toEqual(["areas", "meta", "notifications_claimed", "notifications_sent", "placements", "tasks", "users"]);
    d.close();
    openDb(file).close(); // reopening keeps the schema
  });
});

describe("sync", () => {
  test("applies ops, bumps a monotonic rev and stamps rows", () => {
    const res = seed();
    expect(res.rejected).toEqual([]);
    expect(res.rev).toBe(4);
    expect(res.changes.users.map((u) => [u.id, u.rev, u.deleted, u.emoji])).toEqual([["u1", 1, false, "🙂"]]);
    expect(res.changes.placements[0]).toMatchObject({ id: "p1", weekdays: [1, 3], rev: 4 });
    expect(sync(db, { since: 4, ops: [] })).toEqual({
      rev: 4,
      changes: { users: [], areas: [], tasks: [], placements: [] },
      rejected: [],
    });
  });

  test("put merges fields and leaves the rest alone", () => {
    seed();
    const res = sync(db, { since: 4, ops: [put("placements", "p1", { end_time: "21:00" })] });
    expect(res.changes.placements[0]).toMatchObject({ start_time: "18:00", end_time: "21:00", rev: 5 });
  });

  test("reminder patches replace the array atomically and replay without bumping rev", () => {
    seed();
    const reminders: Reminder[] = [{ amount: 2, unit: "days", enabled: false }, { amount: 0, unit: "hours", enabled: true }];
    const op = put("tasks", "t1", { reminders });
    expect(sync(db, { since: 4, ops: [op] }).changes.tasks[0]?.reminders).toEqual(reminders);
    expect(sync(db, { since: 5, ops: [op] }).rev).toBe(5);
    const invalid = sync(db, { since: 5, ops: [put("tasks", "t1", { reminders: [null] })] });
    expect(invalid.rejected).toHaveLength(1);
    expect(invalid.changes.tasks[0]?.reminders).toEqual(reminders);
  });

  test("deleting a task tombstones its placements; deleting again or a missing row succeeds", () => {
    seed();
    const res = sync(db, { since: 4, ops: [del("tasks", "t1"), del("tasks", "t1"), del("tasks", "nope")] });
    expect(res.rejected).toEqual([]);
    expect(res.rev).toBe(5);
    expect(res.changes.tasks.map((t) => [t.id, t.deleted, t.rev])).toEqual([["t1", true, 5]]);
    expect(res.changes.placements.map((p) => [p.id, p.deleted, p.rev])).toEqual([["p1", true, 5]]);
  });

  test("deleting an area with live tasks is rejected and the area comes back", () => {
    seed();
    const res = sync(db, { since: 4, ops: [del("areas", "a1")] });
    expect(res.rejected).toEqual([{ index: 0, table: "areas", id: "a1", reason: "the area still has tasks" }]);
    expect(res.changes.areas.map((a) => [a.id, a.deleted])).toEqual([["a1", false]]);
    expect(res.rev).toBe(4);
    const after = sync(db, { since: 4, ops: [del("tasks", "t1"), del("areas", "a1")] });
    expect(after.rejected).toEqual([]);
  });

  test("a rejected op rolls back alone and later ops still apply", () => {
    seed();
    const res = sync(db, {
      since: 4,
      ops: [put("tasks", "t1", { name: "Swim" }), put("tasks", "t1", { start_date: "2026-12-01" }), put("tasks", "t1", { position: 3 })],
    });
    expect(res.rejected.map((r) => r.index)).toEqual([1]);
    expect(res.changes.tasks).toHaveLength(1);
    expect(res.changes.tasks[0]).toMatchObject({ name: "Swim", position: 3, start_date: null, rev: 6 });
  });

  test("changing a task away from weekly tombstones its placements", () => {
    seed();
    const res = sync(db, { since: 4, ops: [put("tasks", "t1", { kind: "pending" })] });
    expect(res.changes.placements.map((p) => [p.id, p.deleted])).toEqual([["p1", true]]);
    expect(sync(db, { since: 5, ops: [put("placements", "p2", { task_id: "t1", weekdays: [2], start_time: "08:00", end_time: "09:00" })] }).rejected[0]?.reason).toBe(
      "placements belong to weekly tasks only",
    );
  });

  test("references and immutable fields are enforced", () => {
    seed();
    sync(db, { since: 0, ops: [put("users", "u2", { name: "Bo" }), put("areas", "b1", { user_id: "u2", name: "Work" })] });
    const res = sync(db, {
      since: 0,
      ops: [
        put("tasks", "x", { user_id: "u1", area_id: "b1", name: "X", kind: "someday" }),
        put("tasks", "y", { user_id: "u1", area_id: "missing", name: "Y", kind: "someday" }),
        put("areas", "a1", { user_id: "u2" }),
        put("tasks", "t1", { mood: "ok" }),
      ],
    });
    expect(res.rejected.map((r) => r.reason)).toEqual([
      "the area belongs to another user",
      "the area does not exist",
      "user_id cannot change",
      "unknown field mood",
    ]);
  });

  test("a put resurrects a tombstone (undo)", () => {
    seed();
    sync(db, { since: 4, ops: [del("tasks", "t1")] });
    const res = sync(db, { since: 5, ops: [put("tasks", "t1", {}), put("placements", "p1", {})] });
    expect(res.rejected).toEqual([]);
    expect(res.changes.tasks.map((t) => [t.id, t.deleted, t.rev])).toEqual([["t1", false, 6]]);
    expect(res.changes.placements.map((p) => [p.id, p.deleted, p.rev])).toEqual([["p1", false, 7]]);
  });

  test("a weekly task keeps at least one placement in the final state of a batch", () => {
    seed();
    const p2 = put("placements", "p2", { task_id: "t1", weekdays: [5], start_time: "07:00", end_time: "08:00" });
    // deleting the last placement is refused, the rest of the batch applies
    const last = sync(db, { since: 4, ops: [put("tasks", "t1", { name: "Swim" }), del("placements", "p1")] });
    expect(last.rejected).toEqual([{ index: 1, table: "placements", id: "p1", reason: "a weekly task needs at least one placement" }]);
    expect(last.changes.tasks[0]?.name).toBe("Swim");
    expect(last.changes.placements.map((p) => [p.id, p.deleted])).toEqual([["p1", false]]);
    // replacing a placement in one batch is fine, in either order
    expect(sync(db, { since: 5, ops: [del("placements", "p1"), p2] }).rejected).toEqual([]);
    // a new weekly task needs its placement in the same batch
    const bare = sync(db, { since: 7, ops: [put("tasks", "t2", { user_id: "u1", area_id: "a1", name: "Run", kind: "weekly" })] });
    expect(bare.rejected.map((r) => r.reason)).toEqual(["a weekly task needs at least one placement"]);
    expect(getRow(db, "tasks", "t2")).toBeNull();
    // switching a task to weekly needs a placement too; with one it applies
    sync(db, { since: 7, ops: [put("tasks", "t3", { user_id: "u1", area_id: "a1", name: "Read", kind: "someday" })] });
    expect(sync(db, { since: 8, ops: [put("tasks", "t3", { kind: "weekly" })] }).rejected).toHaveLength(1);
    const ok = sync(db, {
      since: 8,
      ops: [put("tasks", "t3", { kind: "weekly" }), put("placements", "p3", { task_id: "t3", weekdays: [2], start_time: "21:00", end_time: "22:00" })],
    });
    expect(ok.rejected).toEqual([]);
  });

  test("rejected ops on one unchanged row return it once", () => {
    seed();
    const res = sync(db, { since: 4, ops: [del("areas", "a1"), put("areas", "a1", { color: "red" }), del("areas", "a1")] });
    expect(res.rejected).toHaveLength(3);
    expect(res.changes.areas.map((a) => a.id)).toEqual(["a1"]);
  });

  test("malformed ops are rejected by index while valid siblings apply", () => {
    const parsed = parseSyncRequest({
      since: 0,
      ops: [
        { op: "put", table: "users", id: "u1", fields: { name: "Ana" } },
        { op: "put", table: "moods", id: "m1", fields: {} },
        "garbage",
        { op: "put", table: "tasks", id: "x" },
        { op: "del", table: "users", id: "" },
        { op: "put", table: "users", id: "u2", fields: { name: "Bo" } },
      ],
    });
    if (typeof parsed === "string") throw new Error(parsed);
    const res = sync(db, parsed);
    expect(res.rejected.map((r) => [r.index, r.table, r.id])).toEqual([
      [1, null, "m1"],
      [2, null, null],
      [3, "tasks", "x"],
      [4, "users", null],
    ]);
    expect(res.changes.users.map((u) => u.id)).toEqual(["u1", "u2"]);
  });

  test("a user created through sync with the shared helper gets the default areas", () => {
    let n = 0;
    const res = sync(db, { since: 0, ops: newUserOps("u9", { name: "Bo" }, () => `area-${n++}`) });
    expect(res.rejected).toEqual([]);
    expect(res.changes.areas).toHaveLength(7);
  });

  test("since beyond the server rev resets with all live rows", () => {
    seed();
    sync(db, { since: 4, ops: [del("tasks", "t1")] });
    const res = sync(db, { since: 99, ops: [] });
    expect(res.reset).toBe(true);
    expect(res.changes.tasks).toEqual([]);
    expect(res.changes.users.map((u) => u.id)).toEqual(["u1"]);
  });

  test("only a malformed envelope fails the whole request", () => {
    expect(parseSyncRequest({ since: 0, ops: [] })).toEqual({ since: 0, ops: [] });
    for (const bad of [null, {}, { since: -1, ops: [] }, { since: 0 }, { since: 0, ops: {} }]) {
      expect(typeof parseSyncRequest(bad)).toBe("string");
    }
  });
});

describe("services", () => {
  test("adding a user seeds the seven default areas", () => {
    const u = svc.addUser(db, { name: "Ana" });
    expect(svc.listAreas(db, u.id).map((a) => a.name)).toEqual(["Self", "Work", "Body", "Admin", "Home", "Social", "Fun"]);
    expect(currentRev(db)).toBe(8);
  });

  test("areas are uncapped and colors repeat", () => {
    const u = svc.addUser(db, { name: "Ana" });
    for (let i = 0; i < 20; i++) svc.addArea(db, { user_id: u.id, name: `Area ${i}` });
    const areas = svc.listAreas(db, u.id);
    expect(areas).toHaveLength(27);
    expect(new Set(areas.map((a) => a.color)).size).toBe(AREA_COLORS.length);
  });

  test("new pending tasks go first; reorder renumbers the group", () => {
    const u = svc.addUser(db, { name: "Ana" });
    const area = svc.findArea(db, u.id, "home");
    const add = (name: string) => svc.addTask(db, { user_id: u.id, area_id: area.id, name, kind: "pending" });
    const [a, b, c] = [add("a"), add("b"), add("c")];
    const names = () => svc.listTasks(db, u.id, "pending").map((t) => t.name);
    expect(names()).toEqual(["c", "b", "a"]);
    svc.reorderTask(db, c.id, 2);
    expect(names()).toEqual(["b", "a", "c"]);
    svc.reorderTask(db, a.id, 0);
    expect(names()).toEqual(["a", "b", "c"]);
    expect(b.id).toBeString();
  });

  test("service writes throw on rejection", () => {
    const u = svc.addUser(db, { name: "Ana" });
    const area = svc.findArea(db, u.id, "Body");
    svc.addTask(db, { user_id: u.id, area_id: area.id, name: "Gym", kind: "someday" });
    expect(() => svc.removeArea(db, area.id)).toThrow("the area still has tasks");
  });

  test("a command with any rejected op rolls back entirely", () => {
    const u = svc.addUser(db, { name: "Ana" });
    const area = svc.findArea(db, u.id, "Body");
    const rev = currentRev(db);
    const bad = { weekdays: [1] as [1], start_time: "19:00", end_time: "18:00" };
    expect(() => svc.addTask(db, { user_id: u.id, area_id: area.id, name: "Gym", kind: "weekly" }, [bad])).toThrow("midnight");
    expect(svc.listTasks(db, u.id)).toEqual([]);
    expect(currentRev(db)).toBe(rev);
  });
});

// a small id pool so random ops collide on rows
const ids = { areas: ["a1", "a2"], tasks: ["t1", "t2", "t3"], placements: ["p1", "p2", "p3"] };
const opArb: fc.Arbitrary<SyncOp> = fc.oneof(
  fc.record({ id: fc.constantFrom(...ids.areas), name: fc.constantFrom("A", "B"), color: fc.constantFrom(...AREA_COLORS) }).map(({ id, ...f }) =>
    put("areas", id, { user_id: "u1", position: 0, ...f }),
  ),
  fc
    .record({ id: fc.constantFrom(...ids.tasks), area_id: fc.constantFrom(...ids.areas), name: fc.constantFrom("x", "y"), kind: fc.constantFrom("weekly", "pending", "someday", "date") })
    .map(({ id, ...f }) => put("tasks", id, { user_id: "u1", ...f, ...(f.kind === "date" ? { end_date: "2026-12-10" } : { end_date: null }) })),
  fc
    .record({ id: fc.constantFrom(...ids.placements), task_id: fc.constantFrom(...ids.tasks), day: fc.integer({ min: 1, max: 7 }) })
    .map(({ id, day, ...f }) => put("placements", id, { ...f, weekdays: [day], start_time: "08:00", end_time: "09:00" })),
  fc.constantFrom(...(["areas", "tasks", "placements"] as const).flatMap((t) => ids[t].map((id) => del(t, id)))),
);

// a weekly task together with a placement, so weekly tasks also land
const reminderArb = fc.record({
  amount: fc.integer({ min: 0, max: 3 }),
  unit: fc.constantFrom("minutes", "hours", "days", "weeks"),
  enabled: fc.boolean(),
});
const pairArb: fc.Arbitrary<SyncOp[]> = fc
  .record({ task: fc.constantFrom(...ids.tasks), area_id: fc.constantFrom(...ids.areas), placement: fc.constantFrom(...ids.placements), reminders: fc.array(reminderArb, { maxLength: 3 }), day: fc.integer({ min: 1, max: 7 }) })
  .map(({ task, area_id, placement, reminders, day }) => [
    put("tasks", task, { user_id: "u1", area_id, name: "w", kind: "weekly", reminders, end_date: null }),
    put("placements", placement, { task_id: task, weekdays: [day], start_time: "10:00", end_time: "11:00" }),
  ]);
const batchArb = (maxLength: number) => fc.array(fc.oneof(opArb.map((o) => [o]), pairArb), { maxLength }).map((xs) => xs.flat());

const strip = (rows: { rev: number }[]) => rows.map(({ rev: _rev, ...rest }) => rest);
const snapshot = (d: Database) => {
  const c = liveChanges(d);
  return JSON.stringify(TABLES.map((t) => strip(c[t])));
};
const allRows = (d: Database) =>
  JSON.stringify(TABLES.map((t) => strip(d.query<{ rev: number }, []>(`SELECT * FROM ${t} ORDER BY id`).all())));
const storeLive = (s: SyncStore) => JSON.stringify(TABLES.map((t) => strip(liveRows(s[t] as Map<string, { rev: number; deleted: boolean; id: string }>).sort((a, b) => (a.id < b.id ? -1 : 1)))));

describe("sync properties", () => {
  const fresh = () => {
    const d = openDb(":memory:");
    sync(d, { since: 0, ops: [put("users", "u1", { name: "Ana" })] });
    return d;
  };

  test("two clients syncing random batches converge on the server state", () => {
    fc.assert(
      fc.property(fc.array(fc.tuple(fc.boolean(), batchArb(4)), { maxLength: 8 }), (steps) => {
        const d = fresh();
        const clients = [
          { store: emptyStore(), since: 0 },
          { store: emptyStore(), since: 0 },
        ];
        for (const [which, ops] of [...steps, [true, []] as const, [false, []] as const]) {
          const c = clients[which ? 0 : 1];
          if (!c) continue;
          const res = sync(d, { since: c.since, ops: [...ops] });
          c.store = mergeChanges(c.store, res);
          c.since = res.rev;
        }
        const server = JSON.stringify(TABLES.map((t) => strip(liveChanges(d)[t].sort((a, b) => (a.id < b.id ? -1 : 1)))));
        const ok = clients.every((c) => storeLive(c.store) === server);
        d.close();
        return ok;
      }),
    );
  });

  test("replaying an accepted batch yields the same rows; a single op twice does not bump rev", () => {
    fc.assert(
      fc.property(batchArb(6), opArb, (raw, one) => {
        // keep the ops the server accepts, as a client retrying a lost response would
        const probe = fresh();
        const rejected = new Set(applyOps(probe, raw).rejected.map((r) => r.index));
        probe.close();
        const ops = raw.filter((_, i) => !rejected.has(i));
        const d = fresh();
        const accepted = applyOps(d, ops).rejected.length === 0;
        const first = allRows(d);
        applyOps(d, ops); // a replay may reject ops whose effect already landed
        const same = accepted && allRows(d) === first;
        applyOps(d, [one]);
        const rev = currentRev(d);
        const again = applyOps(d, [one]);
        const ok = same && again.rev === rev;
        d.close();
        return ok;
      }),
    );
  });

  test("a delete leaves a tombstone with a newer rev, and deleting again succeeds", () => {
    fc.assert(
      fc.property(batchArb(6), fc.constantFrom("tasks", "placements", "areas") as fc.Arbitrary<"tasks" | "placements" | "areas">, fc.nat(2), (ops, table, i) => {
        const d = fresh();
        applyOps(d, ops);
        const id = ids[table][i % ids[table].length] ?? "";
        const before = getRow(d, table, id);
        const since = currentRev(d);
        const res = sync(d, { since, ops: [del(table, id), del(table, id)] });
        const after = getRow(d, table, id);
        let ok: boolean;
        const allowed = table === "areas" ? "the area still has tasks" : "a weekly task needs at least one placement";
        if (res.rejected.length) ok = res.rejected.length === 2 && res.rejected.every((r) => r.reason === allowed) && after?.deleted === false && res.rev === since;
        else if (!before || before.deleted) ok = res.rev === since;
        else ok = after?.deleted === true && after.rev === since + 1 && res.changes[table].some((r) => r.id === id && r.deleted);
        d.close();
        return ok;
      }),
    );
  });

  test("since beyond the server rev always resets to exactly the live rows", () => {
    fc.assert(
      fc.property(batchArb(6), fc.integer({ min: 1, max: 1000 }), (ops, ahead) => {
        const d = fresh();
        applyOps(d, ops);
        const live = snapshot(d);
        const res = sync(d, { since: currentRev(d) + ahead, ops: [] });
        const rows = JSON.stringify(TABLES.map((t) => strip(res.changes[t])));
        const ok = res.reset === true && rows === live && TABLES.every((t) => res.changes[t].every((r) => !r.deleted));
        d.close();
        return ok;
      }),
    );
  });
});
