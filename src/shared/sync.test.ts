import { expect, test } from "bun:test";
import { applyLocal, emptyChanges, emptyStore, mergeChanges, newUserOps, type SyncOp, type SyncResponse } from "./sync";

const res = (over: Partial<SyncResponse>): SyncResponse => ({ rev: 1, changes: emptyChanges(), rejected: [], ...over });

test("newUserOps creates a user with the seven default areas", () => {
  let n = 0;
  const ops = newUserOps("u", { name: "Ana" }, () => `a${n++}`);
  expect(ops.map((o) => `${o.table}:${o.id}`)).toEqual(["users:u", "areas:a0", "areas:a1", "areas:a2", "areas:a3", "areas:a4", "areas:a5", "areas:a6"]);
});

test("a rejected create with no authoritative row is dropped, not left as a ghost", () => {
  const create: SyncOp = { op: "put", table: "users", id: "u", fields: { name: "Ana", emoji: "🙂", ntfy_topic: "" } };
  const local = applyLocal(emptyStore(), [create]);
  expect(local.users.get("u")?.rev).toBe(0);
  const merged = mergeChanges(local, res({ rejected: [{ index: 0, table: "users", id: "u", reason: "x" }] }));
  expect(merged.users.has("u")).toBe(false);
});

test("a rejected edit of a known row takes the authoritative row", () => {
  const row = { id: "u", name: "Ana", emoji: "🙂", ntfy_topic: "", rev: 3, deleted: false };
  const local = applyLocal(mergeChanges(emptyStore(), res({ rev: 3, changes: { ...emptyChanges(), users: [row] } })), [
    { op: "put", table: "users", id: "u", fields: { name: "" } },
  ]);
  const merged = mergeChanges(local, res({ rev: 3, changes: { ...emptyChanges(), users: [row] }, rejected: [{ index: 0, table: "users", id: "u", reason: "x" }] }));
  expect(merged.users.get("u")?.name).toBe("Ana");
});

test("pending local edits replay over the merged rows", () => {
  const row = { id: "u", name: "Ana", emoji: "🙂", ntfy_topic: "", rev: 4, deleted: false };
  const pending: SyncOp[] = [{ op: "put", table: "users", id: "u", fields: { name: "Ana M" } }];
  const merged = mergeChanges(emptyStore(), res({ rev: 4, changes: { ...emptyChanges(), users: [row] } }), pending);
  expect(merged.users.get("u")).toMatchObject({ name: "Ana M", rev: 4 });
});

test("offline task creation defaults reminders and pending edits replace the array", () => {
  const local = applyLocal(emptyStore(), [{ op: "put", table: "tasks", id: "t", fields: { kind: "weekly" } }]);
  expect(local.tasks.get("t")?.reminders).toEqual([]);
  const reminders = [{ amount: 0, unit: "minutes", enabled: false }] as const;
  const merged = mergeChanges(local, res({}), [
    { op: "put", table: "tasks", id: "t", fields: { reminders: [...reminders] } },
  ]);
  expect(merged.tasks.get("t")?.reminders).toEqual([...reminders]);
  expect(local.tasks.get("t")?.reminders).toEqual([]);
});
