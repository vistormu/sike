import type { Database } from "bun:sqlite";
import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { wallToInstant } from "../shared/time";
import { openDb } from "./db";
import { KEEP_MS, LEASE_MS, type Ntfy, tick } from "./ntfy";
import * as svc from "./services";

const TZ = "Europe/Madrid";
const at = (date: string, h: number, m = 0) => wallToInstant(date, h * 60 + m, TZ);

let db: Database;
let dir: string;
let calls: { url: string; body: string; auth: string | undefined }[];
let status: number;
let ntfy: Ntfy;

beforeEach(() => {
  // a file db, so a second connection can tick alongside
  dir = mkdtempSync(join(tmpdir(), "sike-ntfy-"));
  db = openDb(join(dir, "s.sqlite"));
  calls = [];
  status = 200;
  ntfy = {
    url: "https://ntfy.test",
    token: "secret",
    fetch: async (url, init) => {
      calls.push({ url, body: String(init.body), auth: (init.headers as Record<string, string>).Authorization });
      return new Response("", { status });
    },
  };
  const ana = svc.addUser(db, { name: "Ana", ntfy_topic: "ana" });
  const bo = svc.addUser(db, { name: "Bo" }); // no topic: never notified
  for (const u of [ana, bo]) {
    const body = svc.findArea(db, u.id, "Body");
    svc.addTask(db, { user_id: u.id, area_id: body.id, name: "Gym", kind: "weekly", reminders: [
      { amount: 0, unit: "minutes", enabled: true },
      { amount: 30, unit: "minutes", enabled: true },
    ] }, [
      { weekdays: [1, 2, 3, 4, 5, 6, 7], start_time: "18:00", end_time: "19:30" },
    ]);
  }
});
afterEach(() => {
  db.close();
  rmSync(dir, { recursive: true, force: true });
});

test("two tickers on separate connections send a reminder once", async () => {
  const other = openDb(join(dir, "s.sqlite"));
  const slow: Ntfy = {
    ...ntfy,
    fetch: async (url, init) => {
      await Bun.sleep(20);
      return ntfy.fetch(url, init);
    },
  };
  const now = at("2026-12-07", 18, 2);
  const [a, b] = await Promise.all([tick(db, slow, TZ, now), tick(other, slow, TZ, now)]);
  other.close();
  expect(calls).toHaveLength(1);
  expect(a.sent.length + b.sent.length).toBe(1);
});

test("a claim in flight blocks others until its lease expires", async () => {
  const now = at("2026-12-07", 18, 2);
  const [due] = (await tick(db, ntfy, TZ, now, true)).due;
  const real = 1_000_000_000_000;
  db.query("INSERT INTO notifications_claimed (key, claimed_at) VALUES (?, ?)").run(due?.key ?? "", real);
  expect((await tick(db, { ...ntfy, clock: () => real + 1000 }, TZ, now)).sent).toEqual([]);
  expect((await tick(db, { ...ntfy, clock: () => real + LEASE_MS + 1000 }, TZ, now)).sent).toHaveLength(1);
  expect(calls).toHaveLength(1);
});

test("a stalled request times out and is retried later", async () => {
  const stalled: Ntfy = {
    ...ntfy,
    timeoutMs: 20,
    fetch: (_url, init) =>
      new Promise((_resolve, reject) => init.signal?.addEventListener("abort", () => reject(new Error("aborted")))),
  };
  const r = await tick(db, stalled, TZ, at("2026-12-07", 18, 2));
  expect(r.failed).toHaveLength(1);
  expect((await tick(db, ntfy, TZ, at("2026-12-07", 18, 3))).sent).toHaveLength(1);
});

test("sends what fell due in the last 10 minutes, once", async () => {
  const r = await tick(db, ntfy, TZ, at("2026-12-07", 18, 5));
  expect(r.sent).toHaveLength(1);
  expect(calls).toEqual([{ url: "https://ntfy.test", body: JSON.stringify({ topic: "ana", title: "sike", message: "▶ Gym, until 19:30" }), auth: "Bearer secret" }]);
  await tick(db, ntfy, TZ, at("2026-12-07", 18, 6));
  expect(calls).toHaveLength(1);
  expect((await tick(db, ntfy, TZ, at("2026-12-07", 18, 11))).due).toEqual([]);
});

test("ignores things older than the window", async () => {
  await tick(db, ntfy, TZ, at("2026-12-07", 18, 11));
  expect(calls).toEqual([]);
});

test("records a key only after a 2xx, so failures retry", async () => {
  status = 500;
  const failed = await tick(db, ntfy, TZ, at("2026-12-07", 17, 30));
  expect(failed.failed).toHaveLength(1);
  status = 200;
  const retried = await tick(db, ntfy, TZ, at("2026-12-07", 17, 32));
  expect(retried.sent).toHaveLength(1);
  expect(calls.map((c) => JSON.parse(c.body).message)).toEqual(["▶ Gym starts in 30 minutes", "▶ Gym starts in 30 minutes"]);
  ntfy.fetch = async () => {
    throw new Error("offline");
  };
  expect((await tick(db, ntfy, TZ, at("2026-12-08", 18, 0))).failed).toHaveLength(1);
});

test("dry run sends and records nothing", async () => {
  const r = await tick(db, ntfy, TZ, at("2026-12-07", 18, 0), true);
  expect(r.due.map((d) => d.message)).toEqual(["▶ Gym, until 19:30"]);
  expect(calls).toEqual([]);
  expect((await tick(db, ntfy, TZ, at("2026-12-07", 18, 0))).sent).toHaveLength(1);
});

test("prunes sent keys older than a day", async () => {
  const first = at("2026-12-07", 18, 0);
  await tick(db, ntfy, TZ, first);
  const old = () => db.query<{ n: number }, [number]>("SELECT count(*) AS n FROM notifications_sent WHERE sent_at = ?").get(first)?.n;
  expect(old()).toBe(1);
  await tick(db, ntfy, TZ, first + KEEP_MS + 60_000);
  expect(old()).toBe(0);
});

test("untimed deadline fires its enabled leads around the local 09:00 anchor", async () => {
  const ana = svc.findUser(db, "Ana");
  const area = svc.findArea(db, ana.id, "Body");
  svc.addTask(db, {
    user_id: ana.id, area_id: area.id, name: "Taxes", kind: "date", end_date: "2026-12-10",
    reminders: [
      { amount: 1, unit: "days", enabled: true },
      { amount: 1, unit: "hours", enabled: false },
      { amount: 0, unit: "minutes", enabled: true },
    ],
  });
  expect((await tick(db, ntfy, TZ, at("2026-12-09", 9))).sent).toHaveLength(1);
  expect((await tick(db, ntfy, TZ, at("2026-12-10", 8))).due).toEqual([]);
  expect((await tick(db, ntfy, TZ, at("2026-12-10", 9))).sent).toHaveLength(1);
  expect((await tick(db, ntfy, TZ, at("2026-12-10", 9, 1))).sent).toEqual([]);
});
