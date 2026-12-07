import { expect, test } from "bun:test";
import { emptyChanges, type SyncOp, type SyncRequest, type SyncResponse } from "../shared/sync";
import { MemoryStorage } from "./db";
import { SyncEngine } from "./sync";

const user = (name: string): SyncOp => ({
  op: "put", table: "users", id: "u", fields: { name, emoji: "o", ntfy_topic: "" },
});

function response(name: string, rev: number, extra: Partial<SyncResponse> = {}) {
  const changes = emptyChanges();
  changes.users.push({ id: "u", name, emoji: "o", ntfy_topic: "", deleted: false, rev });
  return Response.json({ changes, rev, rejected: [], ...extra });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

test("durably queues before POST, hydrates offline and flushes on reconnect", async () => {
  const storage = new MemoryStorage();
  const attempted = deferred<void>();
  const offline = async () => { attempted.resolve(); throw new Error("offline"); };
  const writer = new SyncEngine(storage, offline);
  await writer.mutate([user("Ada")]);
  await attempted.promise;
  await writer.syncNow();
  expect(writer.status).toBe("offline");
  expect((await storage.read()).outbox.map(x => x.op)).toEqual([user("Ada")]);

  let online = false;
  const requests: SyncRequest[] = [];
  const reader = new SyncEngine(storage, async (url, init) => {
    expect(url).toBe("/api/sync");
    expect(init.method).toBe("POST");
    if (!online) throw new Error("offline");
    requests.push(JSON.parse(String(init.body)));
    return response("Ada", 4);
  });
  await reader.boot();
  expect(reader.state.records.users.get("u")?.name).toBe("Ada");
  await reader.syncNow();
  online = true;
  await reader.syncNow();
  expect(requests).toEqual([{ since: 0, ops: [user("Ada")] }]);
  expect((await storage.read()).outbox).toEqual([]);
  expect(reader.state.cursor).toBe(4);
  expect(reader.state.records.users.get("u")?.rev).toBe(4);
});

for (const reset of [true, false]) {
  test(`replays new edits over in-flight response (reset=${reset})`, async () => {
    const storage = new MemoryStorage();
    await storage.update(state => {
      state.cursor = reset ? 12 : 0;
      state.records.users.set("old", { id: "old", name: "Old", emoji: "o", ntfy_topic: "", deleted: false, rev: 1 });
      return state;
    });
    const first = deferred<Response>();
    const started = deferred<void>();
    const second = deferred<Response>();
    const followup = deferred<void>();
    const requests: SyncRequest[] = [];
    const engine = new SyncEngine(storage, async (_url, init) => {
      requests.push(JSON.parse(String(init.body)));
      if (requests.length === 1) { started.resolve(); return first.promise; }
      followup.resolve();
      return second.promise;
    });
    await engine.mutate([user("One")]);
    await started.promise;
    const flight = engine.syncNow();
    await engine.mutate([user("Two")]);
    expect(engine.state.records.users.get("u")?.name).toBe("Two");
    expect(requests).toHaveLength(1);
    first.resolve(response("One", 2, reset ? { reset: true } : {}));
    await followup.promise;
    expect(engine.state.records.users.has("old")).toBe(!reset);
    expect(engine.state.records.users.get("u")?.name).toBe("Two");
    expect(requests[1]).toEqual({ since: 2, ops: [user("Two")] });
    second.resolve(response("Two", 3));
    await flight;
    expect(engine.state.outbox).toEqual([]);
    expect(engine.state.cursor).toBe(3);
  });
}

test("rejection restores authoritative fields and reports its reason", async () => {
  const storage = new MemoryStorage();
  const engine = new SyncEngine(storage, async () => response("Ada", 2, {
    rejected: [{ index: 0, table: "users", id: "u", reason: "invalid name" }],
  }));
  const error = deferred<string>();
  engine.onError = error.resolve;
  await engine.mutate([user("")]);
  expect(await error.promise).toBe("invalid name");
  expect((await storage.read()).records.users.get("u")?.name).toBe("Ada");
  expect(engine.state.outbox).toHaveLength(0);
});

for (const reset of [false, true]) {
  test(`drops rejected local-only row and replays later ops (reset=${reset})`, async () => {
    const storage = new MemoryStorage();
    const started = deferred<void>();
    const reply = deferred<Response>();
    const followup = deferred<SyncRequest>();
    let requests = 0;
    const engine = new SyncEngine(storage, async (_url, init) => {
      if (++requests === 1) {
        started.resolve();
        return reply.promise;
      }
      followup.resolve(JSON.parse(String(init.body)));
      throw new Error("offline");
    });
    const later = { ...user("Later"), id: "later" };
    await engine.mutate([user("")]);
    await started.promise;
    expect(engine.state.records.users.get("u")?.rev).toBe(0);
    await engine.mutate([later]);
    reply.resolve(Response.json({
      rev: 2, changes: emptyChanges(), ...(reset ? { reset: true } : {}),
      rejected: [{ index: 0, table: "users", id: "u", reason: "invalid name" }],
    }));
    expect(await followup.promise).toEqual({ since: 2, ops: [later] });
    const state = await storage.read();
    expect(state.records.users.has("u")).toBe(false);
    expect(state.records.users.get("later")?.name).toBe("Later");
    expect(state.outbox.map(entry => entry.op)).toEqual([later]);
  });
}

test("v0.2.2 queued task and placement ops are converted before upload", async () => {
  const storage = new MemoryStorage();
  const legacy = [
    { op: "put", table: "tasks", id: "t", fields: { name: "x", kind: "date", start_date: "2026-12-10", end_date: null, start_time: "09:00",
      all_day: true, notify: true, warn_amount: 2, warn_unit: "days" } },
    { op: "put", table: "placements", id: "p", fields: { weekdays: [1], notify_start: true, notify_end: false } },
    { op: "put", table: "tasks", id: "n", fields: { name: "no legacy" } },
  ] as unknown as SyncOp[];
  await storage.update(state => ({ ...state, outbox: legacy.map((op, i) => ({ key: `k${i}`, op })) }));
  const sent: SyncRequest[] = [];
  const engine = new SyncEngine(storage, async (_url, init) => {
    sent.push(JSON.parse(String(init.body)));
    return response("Ada", 1);
  });
  await engine.syncNow();
  expect(sent[0]!.ops).toEqual([
    { op: "put", table: "tasks", id: "t", fields: { name: "x", kind: "date", start_date: "2026-12-10", end_date: "2026-12-10",
      start_time: null, end_time: null, reminders: [{ amount: 0, unit: "minutes", enabled: true }, { amount: 2, unit: "days", enabled: true }] } },
    { op: "put", table: "placements", id: "p", fields: { weekdays: [1] } },
    { op: "put", table: "tasks", id: "n", fields: { name: "no legacy" } },
  ]);
  expect((await storage.read()).outbox).toEqual([]);
});
