import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { changesSince, currentRev, openDb } from "./db";

test("opening a v0.2.2 store upgrades reminders once and publishes affected rows", () => {
  const dir = mkdtempSync(join(tmpdir(), "sike-upgrade-"));
  const path = join(dir, "live.sqlite");
  const old = new Database(path, { create: true });
  old.exec(`
    CREATE TABLE meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL);
    INSERT INTO meta VALUES ('rev', 15), ('schema', 1);
    CREATE TABLE tasks (id TEXT PRIMARY KEY, user_id TEXT, area_id TEXT, name TEXT, position INTEGER,
      kind TEXT, start_date TEXT, start_time TEXT, end_date TEXT, end_time TEXT,
      all_day INTEGER NOT NULL, notify INTEGER NOT NULL, warn_amount INTEGER, warn_unit TEXT,
      rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE placements (id TEXT PRIMARY KEY, task_id TEXT NOT NULL REFERENCES tasks(id),
      weekdays TEXT, start_time TEXT, end_time TEXT, notify_start INTEGER NOT NULL,
      notify_end INTEGER NOT NULL, rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
    INSERT INTO tasks (id,kind,all_day,notify,warn_amount,warn_unit,rev) VALUES
      ('both','date',1,1,2,'days',1), ('lead','date',0,0,1,'hours',2),
      ('routine','weekly',0,0,NULL,NULL,3), ('end-only','weekly',0,0,NULL,NULL,4);
    INSERT INTO tasks (id,kind,start_date,end_date,all_day,notify,rev) VALUES
      ('allday-start','date','2026-12-10',NULL,1,0,9), ('allday-end','date',NULL,'2026-12-11',1,0,10),
      ('deadline','date',NULL,'2026-12-12',0,0,11);
    INSERT INTO placements VALUES
      ('1','routine','[1]','08:00','09:00',1,0,5,0), ('2','routine','[2]','08:00','09:00',1,0,6,0),
      ('3','end-only','[3]','08:00','09:00',0,1,7,0), ('4','end-only','[4]','08:00','09:00',1,0,8,1);
  `);
  old.close();
  try {
    for (let opening = 0; opening < 2; opening++) {
      const db = openDb(path);
      try {
        expect(currentRev(db)).toBe(16);
        const changes = changesSince(db, 15);
        const start = { amount: 0, unit: "minutes" as const, enabled: true };
        expect(Object.fromEntries(changes.tasks.map(t => [t.id, t.reminders]))).toEqual({
          both: [start, { amount: 2, unit: "days", enabled: true }],
          lead: [{ amount: 1, unit: "hours", enabled: true }],
          routine: [start],
          "end-only": [],
          "allday-start": [],
          "allday-end": [],
          deadline: [],
        });
        // an all-day task with one date keeps both; a plain deadline stays a deadline.
        const dates = Object.fromEntries(changes.tasks.map(t => [t.id, [t.start_date, t.end_date]]));
        expect(dates["allday-start"]).toEqual(["2026-12-10", "2026-12-10"]);
        expect(dates["allday-end"]).toEqual(["2026-12-11", "2026-12-11"]);
        expect(dates.deadline).toEqual([null, "2026-12-12"]);
        expect(changes.placements).toHaveLength(4);
        expect(changes.placements.find(p => p.id === "4")?.deleted).toBe(true);
        expect(db.query("SELECT name FROM pragma_table_info('tasks') WHERE name IN ('notify','all_day','warn_amount','warn_unit')").all()).toEqual([]);
        expect(db.query("SELECT name FROM pragma_table_info('placements') WHERE name IN ('notify_start','notify_end')").all()).toEqual([]);
      } finally {
        db.close();
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reading drops malformed reminder entries and survives corrupt json", () => {
  const dir = mkdtempSync(join(tmpdir(), "sike-reminders-"));
  const path = join(dir, "fresh.sqlite");
  const db = openDb(path);
  db.exec("PRAGMA foreign_keys = OFF");
  try {
    const put = db.prepare("INSERT INTO tasks (id,user_id,area_id,name,position,kind,reminders,rev) VALUES (?,'u','a','n',0,'weekly',?,1)");
    put.run("mixed", JSON.stringify([null, 3, "x", { amount: -1, unit: "hours", enabled: true }, { amount: 1.5, unit: "hours", enabled: true },
      { amount: 5, unit: "years", enabled: true }, { amount: 5, unit: "hours", enabled: "yes" },
      { amount: 5, unit: "hours", enabled: false, extra: 1 }, { amount: 0, unit: "minutes", enabled: true }]));
    put.run("notarray", '{"amount":1}');
    put.run("corrupt", "{oops");
    const by = Object.fromEntries(changesSince(db, 0).tasks.map(t => [t.id, t.reminders]));
    expect(by.mixed).toEqual([{ amount: 5, unit: "hours", enabled: false }, { amount: 0, unit: "minutes", enabled: true }]);
    expect(by.notarray).toEqual([]);
    expect(by.corrupt).toEqual([]);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
