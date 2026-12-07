// one-time upgrade of a go v1 sqlite database into a fresh bun v2 database.
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { fromMinutes } from "../shared/time";
import { openDb } from "./db";

const V1_TABLES = ["users", "areas", "tasks", "placements", "task_dates"];

type Row = Record<string, string | number | null>;

// v1 stored days as a bitmask with one bit per go time.Weekday (sunday = bit 0);
// v2 stores iso weekdays (monday = 1 .. sunday = 7).
export function daysFromMask(mask: number): number[] {
  const out: number[] = [];
  for (let iso = 1; iso <= 7; iso++) if (mask & (1 << (iso % 7))) out.push(iso);
  return out;
}

export function migrateV1(fromPath: string, toPath: string): { users: number; areas: number; tasks: number; placements: number } {
  if (existsSync(toPath)) throw new Error(`${toPath} exists: refusing to overwrite`);
  if (!existsSync(fromPath)) throw new Error(`${fromPath} not found`);
  const src = new Database(fromPath, { strict: true });
  try {
    const names = new Set(src.query<{ name: string }, []>("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name));
    if (names.has("meta") || !V1_TABLES.every((t) => names.has(t))) throw new Error(`${fromPath} is not a v1 database`);
    const userCols = new Set(src.query<{ name: string }, []>("PRAGMA table_info(users)").all().map((r) => r.name));
    const taskCols = new Set(src.query<{ name: string }, []>("PRAGMA table_info(tasks)").all().map((r) => r.name));
    const hasTopic = userCols.has("ntfy_topic");
    const hasDeleted = taskCols.has("deleted");

    const dst = openDb(toPath);
    const counts = { users: 0, areas: 0, tasks: 0, placements: 0 };
    try {
      dst.transaction(() => {
        const userIds = new Map<number, string>();
        const areaIds = new Map<string, string>(); // `${user}:${color}`
        const taskIds = new Map<number, string>();
        const hhmm = (m: number | null) => (m === null ? null : fromMinutes(m));

        const insUser = dst.query("INSERT INTO users (id, name, emoji, ntfy_topic, rev, deleted) VALUES (?, ?, ?, ?, 1, 0)");
        for (const u of src.query<Row, []>("SELECT * FROM users ORDER BY id").all()) {
          const id = crypto.randomUUID();
          userIds.set(u.id as number, id);
          insUser.run(id, u.name as string, u.emoji as string, hasTopic ? ((u.ntfy_topic as string | null) ?? "") : "");
          counts.users++;
        }

        const insArea = dst.query("INSERT INTO areas (id, user_id, name, color, position, rev, deleted) VALUES (?, ?, ?, ?, ?, 1, 0)");
        const perUser = new Map<number, number>();
        for (const a of src.query<Row, []>("SELECT rowid AS rid, * FROM areas ORDER BY user_id, rid").all()) {
          const uid = userIds.get(a.user_id as number);
          if (!uid) continue;
          const position = perUser.get(a.user_id as number) ?? 0;
          perUser.set(a.user_id as number, position + 1);
          const id = crypto.randomUUID();
          areaIds.set(`${a.user_id}:${a.color}`, id);
          insArea.run(id, uid, a.name as string, a.color as string, position);
          counts.areas++;
        }

        const insTask = dst.query(
          `INSERT INTO tasks (id, user_id, area_id, name, position, kind, start_date, start_time, end_date, end_time, reminders, rev, deleted)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0)`,
        );
        const tasks = src
          .query<Row, []>(
            `SELECT t.*, d.start_date, d.start_time, d.end_date, d.end_time, d.notify AS d_notify, d.task_id AS has_dates,
             EXISTS (SELECT 1 FROM placements p WHERE p.task_id = t.id AND p.notify_start = 1) AS weekly_start
             FROM tasks t LEFT JOIN task_dates d ON d.task_id = t.id
             ${hasDeleted ? "WHERE t.deleted = 0" : ""} ORDER BY t.user_id, t."when", t.position, t.id`,
          )
          .all();
        for (const t of tasks) {
          const uid = userIds.get(t.user_id as number);
          const aid = areaIds.get(`${t.user_id}:${t.color}`);
          if (!uid || !aid) continue;
          const id = crypto.randomUUID();
          taskIds.set(t.id as number, id);
          const dated = t.when === "date" && t.has_dates !== null;
          const st = dated ? (t.start_time as number | null) : null;
          const et = dated ? (t.end_time as number | null) : null;
          insTask.run(
            id, uid, aid, t.name as string, t.position as number, t.when as string,
            dated ? (t.start_date as string | null) : null, hhmm(st),
            dated ? (t.end_date as string | null) : null, hhmm(et),
            JSON.stringify((dated && t.d_notify) || (t.when === "weekly" && t.weekly_start)
              ? [{ amount: 0, unit: "minutes", enabled: true }] : []),
          );
          counts.tasks++;
        }

        const insPlace = dst.query(
          `INSERT INTO placements (id, task_id, weekdays, start_time, end_time, rev, deleted)
           VALUES (?, ?, ?, ?, ?, 1, 0)`,
        );
        for (const p of src.query<Row, []>(`SELECT * FROM placements ORDER BY task_id, start, id`).all()) {
          const tid = taskIds.get(p.task_id as number);
          if (!tid) continue;
          insPlace.run(crypto.randomUUID(), tid, JSON.stringify(daysFromMask(p.days as number)), fromMinutes(p.start as number), fromMinutes(p.end as number));
          counts.placements++;
        }
        dst.query("UPDATE meta SET value = 1 WHERE key = 'rev'").run();
      })();
    } finally {
      dst.close();
    }
    return counts;
  } finally {
    src.close();
  }
}
