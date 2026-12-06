// POST /api/sync engine: applies ops in order inside one transaction with a
// savepoint per op, bumps the monotonic rev on each write and returns changes.
import type { Database } from "bun:sqlite";
import type { RejectedOp, SyncChanges, SyncOp, SyncResponse } from "../shared/sync";
import { type Records, type Row, TABLES, type Table } from "../shared/types";
import { fieldsOf, validateRecord } from "../shared/validate";
import { changesSince, currentRev, getRow, liveChanges, toDb } from "./db";

class Rejection extends Error {}
const NEEDS_PLACEMENT = "a weekly task needs at least one placement";
const reject = (reason: string): never => {
  throw new Rejection(reason);
};

const DEFAULTS: { [K in Table]: Partial<Records[K]> } = {
  users: { emoji: "🙂", ntfy_topic: "" },
  areas: { color: "lavender", position: 0 },
  tasks: {
    position: 0,
    start_date: null,
    start_time: null,
    end_date: null,
    end_time: null,
    all_day: false,
    notify: false,
    warn_amount: null,
    warn_unit: null,
  },
  placements: { notify_start: false, notify_end: false },
};

const IMMUTABLE: { [K in Table]: readonly string[] } = {
  users: [],
  areas: ["user_id"],
  tasks: ["user_id"],
  placements: ["task_id"],
};

// an op as parsed from an untrusted body: malformed ops are kept by index so
// they are rejected alone while their valid siblings still apply.
export type ParsedOp = SyncOp | { op: "invalid"; table: Table | null; id: string | null; reason: string };

export interface ParsedRequest {
  since: number;
  ops: ParsedOp[];
}

// parses an untrusted request body. only a malformed envelope is an error.
export function parseSyncRequest(body: unknown): ParsedRequest | string {
  if (typeof body !== "object" || body === null) return "body must be an object";
  const { since, ops } = body as Record<string, unknown>;
  if (typeof since !== "number" || !Number.isSafeInteger(since) || since < 0) return "since must be a non-negative integer";
  if (!Array.isArray(ops)) return "ops must be a list";
  return { since, ops: ops.map(parseOp) };
}

function parseOp(op: unknown): ParsedOp {
  const o = (typeof op === "object" && op !== null ? op : {}) as Record<string, unknown>;
  const table = TABLES.includes(o.table as Table) ? (o.table as Table) : null;
  const id = typeof o.id === "string" && o.id !== "" && o.id.length <= 64 ? o.id : null;
  const invalid = (reason: string): ParsedOp => ({ op: "invalid", table, id, reason });
  if (typeof op !== "object" || op === null) return invalid("an op must be an object");
  if (o.op !== "put" && o.op !== "del") return invalid("op must be put or del");
  if (!table) return invalid(`table must be one of ${TABLES.join(", ")}`);
  if (!id) return invalid("id must be a non-empty string of at most 64 characters");
  if (o.op === "del") return { op: "del", table, id };
  if (typeof o.fields !== "object" || o.fields === null || Array.isArray(o.fields)) return invalid("put needs fields");
  return { op: "put", table, id, fields: o.fields } as SyncOp;
}

export interface Applied {
  rev: number;
  rejected: RejectedOp[];
}

// thrown by atomic batches (cli commands): the whole command rolls back.
export class BatchRejected extends Error {
  constructor(readonly rejected: RejectedOp[]) {
    // name the root cause, not the placement rule it cascaded into
    const r = rejected.find((x) => x.reason !== NEEDS_PLACEMENT) ?? rejected[0];
    super(r ? `${r.table ?? "op"} ${r.id ?? r.index}: ${r.reason}` : "rejected");
  }
}

// applies ops in one immediate transaction. each successful write takes a new
// rev. atomic batches roll back entirely when any op is rejected.
export function applyOps(db: Database, ops: readonly ParsedOp[], opts: { atomic?: boolean } = {}): Applied {
  return db
    .transaction(() => {
      const applied = applyBatch(db, ops);
      if (opts.atomic && applied.rejected.length) throw new BatchRejected(applied.rejected);
      return applied;
    })
    .immediate();
}

// one immediate transaction holds the write lock from reading the starting
// rev through the response reads, so no other connection interleaves.
export function sync(db: Database, req: ParsedRequest): SyncResponse {
  return db
    .transaction((): SyncResponse => {
      const before = currentRev(db);
      const { rev, rejected } = applyBatch(db, req.ops);
      if (req.since > before) return { rev, changes: liveChanges(db), rejected, reset: true };
      const changes = changesSince(db, req.since);
      addAuthoritative(db, changes, rejected);
      return { rev, changes, rejected };
    })
    .immediate();
}

// rows touched by rejected ops come back as they are so the client converges.
function addAuthoritative(db: Database, changes: SyncChanges, rejected: RejectedOp[]) {
  const seen = new Set<string>();
  for (const t of TABLES) for (const row of changes[t]) seen.add(`${t}:${row.id}`);
  for (const r of rejected) {
    if (r.table === null || r.id === null || seen.has(`${r.table}:${r.id}`)) continue;
    seen.add(`${r.table}:${r.id}`);
    const row = getRow(db, r.table, r.id);
    if (row) (changes[r.table] as Row<Records[Table]>[]).push(row);
  }
}

// runs ops with a savepoint each, then checks the final state: every weekly
// task the batch touched keeps at least one live placement. if not, the batch
// rolls back and reruns with the culprit ops rejected, so tasks and their
// placements can be created or replaced together in one batch.
function applyBatch(db: Database, ops: readonly ParsedOp[]): Applied {
  const forced = new Map<number, string>();
  for (;;) {
    db.exec("SAVEPOINT batch");
    const start = currentRev(db);
    const { rev, rejected } = runOps(db, ops, start, forced);
    const taskOf = touchedTasks(db, ops);
    const bad = new Set([...new Set(taskOf.values())].filter((id) => !hasPlacement(db, id)));
    if (bad.size === 0) {
      db.query("UPDATE meta SET value = ? WHERE key = 'rev'").run(rev);
      db.exec("RELEASE batch");
      return { rev, rejected };
    }
    db.exec("ROLLBACK TO batch");
    db.exec("RELEASE batch");
    const done = new Set(rejected.map((r) => r.index));
    const related = [...taskOf].filter(([i, t]) => bad.has(t) && !done.has(i)).map(([i]) => i);
    const culprits = related.filter((i) => isCulprit(db, ops[i]));
    const add = culprits.length ? culprits : related;
    if (add.length === 0) throw new Error("weekly placement check did not converge");
    for (const i of add) forced.set(i, NEEDS_PLACEMENT);
  }
}

function runOps(db: Database, ops: readonly ParsedOp[], start: number, forced: Map<number, string>): Applied {
  let rev = start;
  const rejected: RejectedOp[] = [];
  ops.forEach((op, index) => {
    const reason = op.op === "invalid" ? op.reason : forced.get(index);
    if (reason !== undefined) {
      rejected.push({ index, table: op.table, id: op.id, reason });
      return;
    }
    if (op.op === "invalid") return;
    db.exec("SAVEPOINT op");
    try {
      if (applyOne(db, op, rev + 1)) rev += 1;
      db.exec("RELEASE op");
    } catch (e) {
      db.exec("ROLLBACK TO op");
      db.exec("RELEASE op");
      if (!(e instanceof Rejection)) throw e;
      rejected.push({ index, table: op.table, id: op.id, reason: e.message });
    }
  });
  return { rev, rejected };
}

// op index -> the task whose placements it may affect.
function touchedTasks(db: Database, ops: readonly ParsedOp[]): Map<number, string> {
  const out = new Map<number, string>();
  ops.forEach((op, i) => {
    if (op.op === "invalid") return;
    if (op.table === "tasks") out.set(i, op.id);
    if (op.table === "placements") {
      const fromFields = op.op === "put" ? (op.fields as { task_id?: unknown }).task_id : undefined;
      const taskId = getRow(db, "placements", op.id)?.task_id ?? (typeof fromFields === "string" ? fromFields : undefined);
      if (taskId) out.set(i, taskId);
    }
  });
  return out;
}

function hasPlacement(db: Database, taskId: string): boolean {
  const task = getRow(db, "tasks", taskId);
  if (!task || task.deleted || task.kind !== "weekly") return true;
  return db.query("SELECT 1 FROM placements WHERE task_id = ? AND deleted = 0 LIMIT 1").get(taskId) !== null;
}

// judged against the state before the batch: deleting a placement, or a put
// that makes a task weekly (new, revived, or switched from another kind).
function isCulprit(db: Database, op: ParsedOp | undefined): boolean {
  if (!op || op.op === "invalid") return false;
  if (op.table === "placements") return op.op === "del";
  if (op.table === "tasks" && op.op === "put") {
    const old = getRow(db, "tasks", op.id);
    return !old || old.deleted || old.kind !== "weekly";
  }
  return false;
}

// returns true when it wrote at rev.
function applyOne(db: Database, op: SyncOp, rev: number): boolean {
  return op.op === "del" ? del(db, op.table, op.id, rev) : put(db, op.table, op.id, op.fields, rev);
}

function stamp(db: Database, table: Table, where: string, params: string[], rev: number) {
  db.query(`UPDATE ${table} SET deleted = 1, rev = ? WHERE deleted = 0 AND ${where}`).run(rev, ...params);
}

function del(db: Database, table: Table, id: string, rev: number): boolean {
  const row = getRow(db, table, id);
  if (!row || row.deleted) return false; // deleting a missing or deleted row succeeds
  if (table === "areas") {
    const live = db.query("SELECT 1 FROM tasks WHERE area_id = ? AND deleted = 0 LIMIT 1").get(id);
    if (live) reject("the area still has tasks");
  }
  if (table === "users") {
    stamp(db, "placements", "task_id IN (SELECT id FROM tasks WHERE user_id = ?)", [id], rev);
    stamp(db, "tasks", "user_id = ?", [id], rev);
    stamp(db, "areas", "user_id = ?", [id], rev);
  }
  if (table === "tasks") stamp(db, "placements", "task_id = ?", [id], rev);
  stamp(db, table, "id = ?", [id], rev);
  return true;
}

function put(db: Database, table: Table, id: string, fields: object, rev: number): boolean {
  const old = getRow(db, table, id);
  const patch = { ...fields } as Record<string, unknown>;
  if ("id" in patch && patch.id !== id) reject("id in fields does not match");
  for (const key of Object.keys(patch)) {
    if (!(fieldsOf(table) as readonly string[]).includes(key)) reject(`unknown field ${key}`);
    if (patch[key] === undefined) delete patch[key];
  }
  let base: Record<string, unknown> = { ...DEFAULTS[table] };
  if (old) {
    const { rev: _rev, deleted: _deleted, ...rest } = old;
    base = rest;
    for (const key of IMMUTABLE[table]) {
      if (key in patch && patch[key] !== base[key]) reject(`${key} cannot change`);
    }
  }
  const checked = validateRecord(table, { ...base, ...patch, id });
  if (!checked.ok) return reject(checked.error);
  const record = checked.value;
  checkRefs(db, table, record);
  if (old && !old.deleted && sameRecord(old, record)) return false; // nothing changed
  const values = { ...toDb(record), rev, deleted: 0 };
  const cols = Object.keys(values);
  db.query(
    `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})
     ON CONFLICT(id) DO UPDATE SET ${cols.filter((c) => c !== "id").map((c) => `${c} = excluded.${c}`).join(", ")}`,
  ).run(...(Object.values(values) as (string | number | null)[]));
  if (table === "tasks" && (record as Records["tasks"]).kind !== "weekly") {
    stamp(db, "placements", "task_id = ?", [id], rev);
  }
  return true;
}

function sameRecord(old: object, record: object): boolean {
  const a = toDb(old);
  return Object.entries(toDb(record)).every(([k, v]) => a[k] === v);
}

function live<K extends Table>(db: Database, table: K, id: string): Row<Records[K]> | null {
  const row = getRow(db, table, id);
  return row && !row.deleted ? row : null;
}

function checkRefs(db: Database, table: Table, record: Records[Table]) {
  if (table === "areas") {
    const a = record as Records["areas"];
    if (!live(db, "users", a.user_id)) reject("the user does not exist");
  } else if (table === "tasks") {
    const t = record as Records["tasks"];
    if (!live(db, "users", t.user_id)) reject("the user does not exist");
    const area = live(db, "areas", t.area_id);
    if (!area) reject("the area does not exist");
    if (area && area.user_id !== t.user_id) reject("the area belongs to another user");
  } else if (table === "placements") {
    const p = record as Records["placements"];
    const task = live(db, "tasks", p.task_id);
    if (!task) reject("the task does not exist");
    if (task && task.kind !== "weekly") reject("placements belong to weekly tasks only");
  }
}

