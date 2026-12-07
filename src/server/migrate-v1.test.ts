import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openDb, liveData } from "./db";
import { daysFromMask, migrateV1 } from "./migrate-v1";

function v1(path: string) {
  const db = new Database(path, { create: true });
  db.exec(`
CREATE TABLE goose_db_version (id INTEGER PRIMARY KEY, version_id INTEGER, is_applied INTEGER);
CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT NOT NULL, emoji TEXT NOT NULL);
CREATE TABLE areas (user_id INTEGER NOT NULL, color TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (user_id, color));
CREATE TABLE tasks (id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL, "when" TEXT NOT NULL, position INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
CREATE TABLE placements (id INTEGER PRIMARY KEY, task_id INTEGER NOT NULL, days INTEGER NOT NULL, start INTEGER NOT NULL, "end" INTEGER NOT NULL, notify_start INTEGER NOT NULL DEFAULT 0, notify_end INTEGER NOT NULL DEFAULT 0);
CREATE TABLE task_dates (task_id INTEGER PRIMARY KEY, start_date TEXT, start_time INTEGER, end_date TEXT NOT NULL, end_time INTEGER, notify INTEGER NOT NULL DEFAULT 0);
INSERT INTO users VALUES (1, 'You', '🦊'), (2, 'Ana', '🌿');
INSERT INTO areas VALUES (1, 'sky', 'Work'), (1, 'mint', 'Home'), (2, 'sky', 'Job');
INSERT INTO tasks VALUES (1, 1, 'Work', 'sky', 'weekly', -1, 0), (2, 1, 'Dentist', 'mint', 'date', -2, 0),
 (3, 1, 'Taxes', 'mint', 'date', -3, 0), (4, 1, 'Trip', 'sky', 'date', -4, 0), (5, 1, 'Call', 'sky', 'pending', -5, 0),
 (6, 1, 'Dune', 'mint', 'someday', -6, 0), (7, 2, 'Gone', 'sky', 'pending', -1, 1), (8, 2, 'Ana job', 'sky', 'weekly', -1, 0);
INSERT INTO placements VALUES (1, 1, 62, 540, 1020, 1, 0), (2, 7, 1, 60, 120, 0, 0), (3, 8, 65, 600, 660, 0, 1);
INSERT INTO task_dates VALUES (2, '2026-12-10', 660, '2026-12-10', 720, 1), (3, NULL, NULL, '2026-12-12', NULL, 0), (4, '2026-12-20', NULL, '2026-12-24', NULL, 0);
`);
  db.close();
}

test("daysFromMask: go weekday bits to iso weekdays", () => {
  expect(daysFromMask(62)).toEqual([1, 2, 3, 4, 5]);
  expect(daysFromMask(65)).toEqual([6, 7]);
  expect(daysFromMask(1)).toEqual([7]);
});

test("migrates a v1 database", () => {
  const dir = mkdtempSync(join(tmpdir(), "sike-mig-"));
  v1(join(dir, "v1.db"));
  const to = join(dir, "v2.db");
  expect(migrateV1(join(dir, "v1.db"), to)).toEqual({ users: 2, areas: 3, tasks: 7, placements: 2 });
  const db = openDb(to);
  expect(db.query("SELECT value FROM meta WHERE key = 'rev'").get()).toEqual({ value: 1 });
  const d = liveData(db);
  const you = d.users.find((u) => u.name === "You")!;
  expect(d.areas.filter((a) => a.user_id === you.id).sort((a, b) => a.position - b.position).map((a) => [a.color, a.position])).toEqual([["sky", 0], ["mint", 1]]);
  const task = (n: string) => d.tasks.find((t) => t.name === n)!;
  expect(task("Dentist")).toMatchObject({ kind: "date", start_date: "2026-12-10", start_time: "11:00", end_time: "12:00", reminders: [{ amount: 0, unit: "minutes", enabled: true }] });
  expect(task("Taxes")).toMatchObject({ start_date: null, end_date: "2026-12-12", end_time: null, reminders: [] });
  expect(task("Trip")).toMatchObject({ start_date: "2026-12-20", end_date: "2026-12-24", reminders: [] });
  expect(task("Call").kind).toBe("pending");
  expect(task("Dune").kind).toBe("someday");
  expect(d.tasks.find((t) => t.name === "Gone")).toBeUndefined();
  expect(task("Work").reminders).toEqual([{ amount: 0, unit: "minutes", enabled: true }]);
  expect(task("Ana job").reminders).toEqual([]);
  const w = d.placements.find((p) => p.task_id === task("Work").id)!;
  expect(w).toMatchObject({ weekdays: [1, 2, 3, 4, 5], start_time: "09:00", end_time: "17:00" });
  expect(d.placements.find((p) => p.task_id === task("Ana job").id)!.weekdays).toEqual([6, 7]);
  expect(task("Work").area_id).toBe(d.areas.find((a) => a.user_id === you.id && a.color === "sky")!.id);
  db.close();
});

test("refuses to overwrite and non-v1 sources", () => {
  const dir = mkdtempSync(join(tmpdir(), "sike-mig-"));
  v1(join(dir, "v1.db"));
  writeFileSync(join(dir, "exists.db"), "");
  expect(() => migrateV1(join(dir, "v1.db"), join(dir, "exists.db"))).toThrow("refusing to overwrite");
  openDb(join(dir, "v2.db")).close();
  expect(() => migrateV1(join(dir, "v2.db"), join(dir, "out.db"))).toThrow("not a v1");
});
