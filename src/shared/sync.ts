// sync wire types for POST /api/sync and the client-side merge.
import { type Area, DEFAULT_AREAS, type Placement, type Records, type Row, type Table, type Task, type User } from "./types";

export type PutOp<K extends Table = Table> = {
  op: "put";
  table: K;
  id: string;
  fields: Partial<Omit<Records[K], "id">>;
};
export type DelOp = { op: "del"; table: Table; id: string };
export type SyncOp = PutOp | DelOp;

export interface SyncRequest {
  since: number;
  ops: SyncOp[];
}

export interface SyncChanges {
  users: Row<User>[];
  areas: Row<Area>[];
  tasks: Row<Task>[];
  placements: Row<Placement>[];
}

// table and id are null only when the op itself is malformed.
export interface RejectedOp {
  index: number; // position of the op in the request
  table: Table | null;
  id: string | null;
  reason: string;
}

export interface SyncResponse {
  rev: number;
  changes: SyncChanges;
  rejected: RejectedOp[];
  reset?: true;
}

export type SyncStore = { [K in Table]: Map<string, Row<Records[K]>> };

export function emptyChanges(): SyncChanges {
  return { users: [], areas: [], tasks: [], placements: [] };
}

export function emptyStore(): SyncStore {
  return { users: new Map(), areas: new Map(), tasks: new Map(), placements: new Map() };
}

// the ops that create a user with the seven default areas. ids come from the
// caller (crypto.randomUUID() on the client), so the server never seeds.
export function newUserOps(
  userId: string,
  fields: Partial<Omit<User, "id">> & { name: string },
  newId: () => string,
): SyncOp[] {
  return [
    { op: "put", table: "users", id: userId, fields },
    ...DEFAULT_AREAS.map(
      (a, position): SyncOp => ({ op: "put", table: "areas", id: newId(), fields: { user_id: userId, name: a.name, color: a.color, position } }),
    ),
  ];
}

// applies ops optimistically to a local store (rev 0 marks a local-only row).
export function applyLocal(store: SyncStore, ops: readonly SyncOp[]): SyncStore {
  const next = copy(store);
  for (const op of ops) {
    const map = next[op.table] as Map<string, Row<Records[Table]>>;
    const old = map.get(op.id);
    if (op.op === "del") {
      if (old) map.set(op.id, { ...old, deleted: true });
    } else {
      const initial = op.table === "tasks" ? { rev: 0, reminders: [] } : { rev: 0 };
      map.set(op.id, { ...(old ?? initial), ...op.fields, id: op.id, deleted: false } as Row<Records[Table]>);
    }
  }
  return next;
}

function copy(store: SyncStore): SyncStore {
  return {
    users: new Map(store.users),
    areas: new Map(store.areas),
    tasks: new Map(store.tasks),
    placements: new Map(store.placements),
  };
}

// applies a sync response to a local store. a reset replaces the store.
// rows only replace local rows with a lower or equal rev. a rejected target
// the server returned no row for does not exist there, so it is dropped.
// pending ops (outbox entries written after the request) replay on top.
export function mergeChanges(store: SyncStore, res: SyncResponse, pending: readonly SyncOp[] = []): SyncStore {
  const next: SyncStore = res.reset ? emptyStore() : copy(store);
  mergeTable(next.users, res.changes.users);
  mergeTable(next.areas, res.changes.areas);
  mergeTable(next.tasks, res.changes.tasks);
  mergeTable(next.placements, res.changes.placements);
  for (const r of res.rejected) {
    if (r.table === null || r.id === null) continue;
    const returned = (res.changes[r.table] as { id: string }[]).some((row) => row.id === r.id);
    if (!returned && next[r.table].get(r.id)?.rev === 0) next[r.table].delete(r.id);
  }
  return pending.length ? applyLocal(next, pending) : next;
}

function mergeTable<T extends { id: string; rev: number }>(map: Map<string, T>, rows: T[]) {
  for (const row of rows) {
    const old = map.get(row.id);
    if (!old || old.rev <= row.rev) map.set(row.id, row);
  }
}

export function liveRows<T extends { deleted: boolean }>(map: Map<string, T>): T[] {
  return [...map.values()].filter((row) => !row.deleted);
}
