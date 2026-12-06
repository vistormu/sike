// sqlite store in wal mode: schema, row mapping and reads.
import { Database } from "bun:sqlite";
import type { SyncChanges } from "../shared/sync";
import type { Area, Placement, Records, Row, Table, Task, User, Weekday } from "../shared/types";

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
INSERT OR IGNORE INTO meta (key, value) VALUES ('rev', 0), ('schema', 1);
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  emoji TEXT NOT NULL,
  ntfy_topic TEXT NOT NULL,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS areas (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  color TEXT NOT NULL,
  position INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  area_id TEXT NOT NULL REFERENCES areas(id),
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  kind TEXT NOT NULL,
  start_date TEXT,
  start_time TEXT,
  end_date TEXT,
  end_time TEXT,
  all_day INTEGER NOT NULL,
  notify INTEGER NOT NULL,
  warn_amount INTEGER,
  warn_unit TEXT,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS placements (
  id TEXT PRIMARY KEY,
  task_id TEXT NOT NULL REFERENCES tasks(id),
  weekdays TEXT NOT NULL,
  start_time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  notify_start INTEGER NOT NULL,
  notify_end INTEGER NOT NULL,
  rev INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS users_rev ON users(rev);
CREATE INDEX IF NOT EXISTS areas_rev ON areas(rev);
CREATE INDEX IF NOT EXISTS areas_user ON areas(user_id);
CREATE INDEX IF NOT EXISTS tasks_rev ON tasks(rev);
CREATE INDEX IF NOT EXISTS tasks_area ON tasks(area_id);
CREATE INDEX IF NOT EXISTS placements_rev ON placements(rev);
CREATE INDEX IF NOT EXISTS placements_task ON placements(task_id);
-- server only, never synced
CREATE TABLE IF NOT EXISTS notifications_sent (key TEXT PRIMARY KEY, sent_at INTEGER NOT NULL);
-- server only: in-flight deliveries, so two tickers never send the same key
CREATE TABLE IF NOT EXISTS notifications_claimed (key TEXT PRIMARY KEY, claimed_at INTEGER NOT NULL);
`;

export function openDb(path: string): Database {
  const db = new Database(path, { create: true, strict: true });
  db.exec("PRAGMA journal_mode = WAL");
  db.exec("PRAGMA foreign_keys = ON");
  db.exec("PRAGMA busy_timeout = 5000");
  db.exec(SCHEMA);
  return db;
}

export function currentRev(db: Database): number {
  return db.query<{ value: number }, []>("SELECT value FROM meta WHERE key = 'rev'").get()?.value ?? 0;
}

type Raw = Record<string, string | number | null>;

const flag = (v: unknown) => v === 1;

const fromDb: { [K in Table]: (r: Raw) => Row<Records[K]> } = {
  users: (r) => ({
    id: r.id as string,
    name: r.name as string,
    emoji: r.emoji as string,
    ntfy_topic: r.ntfy_topic as string,
    rev: r.rev as number,
    deleted: flag(r.deleted),
  }),
  areas: (r) => ({
    id: r.id as string,
    user_id: r.user_id as string,
    name: r.name as string,
    color: r.color as Area["color"],
    position: r.position as number,
    rev: r.rev as number,
    deleted: flag(r.deleted),
  }),
  tasks: (r) => ({
    id: r.id as string,
    user_id: r.user_id as string,
    area_id: r.area_id as string,
    name: r.name as string,
    position: r.position as number,
    kind: r.kind as Task["kind"],
    start_date: r.start_date as string | null,
    start_time: r.start_time as string | null,
    end_date: r.end_date as string | null,
    end_time: r.end_time as string | null,
    all_day: flag(r.all_day),
    notify: flag(r.notify),
    warn_amount: r.warn_amount as number | null,
    warn_unit: r.warn_unit as Task["warn_unit"],
    rev: r.rev as number,
    deleted: flag(r.deleted),
  }),
  placements: (r) => ({
    id: r.id as string,
    task_id: r.task_id as string,
    weekdays: JSON.parse(r.weekdays as string) as Weekday[],
    start_time: r.start_time as string,
    end_time: r.end_time as string,
    notify_start: flag(r.notify_start),
    notify_end: flag(r.notify_end),
    rev: r.rev as number,
    deleted: flag(r.deleted),
  }),
};

export function toDb(record: object): Record<string, string | number | null> {
  const out: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(record)) {
    out[k] = typeof v === "boolean" ? (v ? 1 : 0) : Array.isArray(v) ? JSON.stringify(v) : (v as string | number | null);
  }
  return out;
}

export function getRow<K extends Table>(db: Database, table: K, id: string): Row<Records[K]> | null {
  const raw = db.query<Raw, [string]>(`SELECT * FROM ${table} WHERE id = ?`).get(id);
  return raw ? fromDb[table](raw) : null;
}

export function selectRows<K extends Table>(db: Database, table: K, where = "1", params: (string | number)[] = []): Row<Records[K]>[] {
  return db
    .query<Raw, (string | number)[]>(`SELECT * FROM ${table} WHERE ${where} ORDER BY rev, id`)
    .all(...params)
    .map((r) => fromDb[table](r));
}

export function changesSince(db: Database, since: number): SyncChanges {
  return {
    users: selectRows(db, "users", "rev > ?", [since]),
    areas: selectRows(db, "areas", "rev > ?", [since]),
    tasks: selectRows(db, "tasks", "rev > ?", [since]),
    placements: selectRows(db, "placements", "rev > ?", [since]),
  };
}

export function liveChanges(db: Database): SyncChanges {
  return {
    users: selectRows(db, "users", "deleted = 0"),
    areas: selectRows(db, "areas", "deleted = 0"),
    tasks: selectRows(db, "tasks", "deleted = 0"),
    placements: selectRows(db, "placements", "deleted = 0"),
  };
}

export interface LiveData {
  users: User[];
  areas: Area[];
  tasks: Task[];
  placements: Placement[];
}

const strip = <T extends { rev: number; deleted: boolean }>({ rev: _r, deleted: _d, ...rest }: T) => rest;

export function liveData(db: Database): LiveData {
  const c = liveChanges(db);
  return {
    users: c.users.map(strip),
    areas: c.areas.map(strip),
    tasks: c.tasks.map(strip),
    placements: c.placements.map(strip),
  };
}
