import type { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { version } from "../../package.json";
import { currentRev, openDb } from "../server/db";
import { wallToInstant } from "../shared/time";
import { type Io, parseDays, run, VERSION } from "./index";

let db: Database;
let out: string[];
let err: string[];
let sent: { url: string; body: string }[];
const atStart = [{ amount: 0, unit: "minutes", enabled: true }];
const before = [{ amount: 2, unit: "days", enabled: false }];
const now = wallToInstant("2026-12-02", 12 * 60, "Europe/Madrid"); // a wednesday

beforeEach(() => {
  db = openDb(":memory:");
  out = [];
  err = [];
  sent = [];
});
afterEach(() => db.close());

const io = (env: Record<string, string> = {}): Io => ({
  env: { SIKE_NTFY_URL: "https://ntfy.test", ...env },
  out: (l) => out.push(l),
  err: (l) => err.push(l),
  db,
  now: () => now,
  fetch: async (url, init) => {
    sent.push({ url, body: String(init.body) });
    return new Response("ok");
  },
});

async function sike(...argv: string[]): Promise<string> {
  out = [];
  err = [];
  const code = await run(argv, io());
  if (code !== 0) throw new Error(`exit ${code}: ${err.join("\n")}`);
  return out.join("\n");
}

const json = async <T>(...argv: string[]) => JSON.parse(await sike(...argv, "--json")) as T;

test("--version prints the build version (package.json in dev)", async () => {
  expect(VERSION).toBe(version);
  expect(await sike("--version")).toBe(version);
});

test("unknown commands print usage and exit 2", async () => {
  expect(await run(["nope"], io())).toBe(2);
  expect(await run(["op", "mood", "add"], io())).toBe(2);
  expect(err.join("\n")).toContain("usage:");
});

describe("op", () => {
  test("user, area, task and placement round trip through the services and bump rev", async () => {
    const userId = await sike("op", "user", "add", "--name", "Ana", "--emoji", "🌿", "--topic", "ana");
    expect((await json<{ name: string }[]>("op", "user", "list")).map((u) => u.name)).toEqual(["Ana"]);
    expect((await json<{ name: string }[]>("op", "area", "list")).map((a) => a.name)).toEqual(["Self", "Work", "Body", "Admin", "Home", "Social", "Fun"]);
    const extra = await sike("op", "area", "add", "--user", "ana", "--name", "Music", "--color", "lavender");
    await sike("op", "area", "edit", extra, "--color", "sage");
    const rev = currentRev(db);

    const gym = await sike("op", "task", "add", "--area", "Body", "--name", "Gym", "--kind", "weekly", "--days", "mon,wed", "--start", "18:00", "--end", "19:30", "--reminders", JSON.stringify(atStart));
    expect(currentRev(db)).toBe(rev + 2);
    const placements = await json<{ id: string; weekdays: number[] }[]>("op", "placement", "list", "--task", gym);
    expect(placements.map((p) => p.weekdays)).toEqual([[1, 3]]);
    const p2 = await sike("op", "placement", "add", "--task", gym, "--days", "5", "--start", "07:00", "--end", "08:00");
    await sike("op", "placement", "rm", p2);

    const report = await sike("op", "task", "add", "--area", "Work", "--name", "Report", "--kind", "date", "--start-date", "2026-12-03", "--reminders", JSON.stringify(before));
    const edited = await json<{ start_date: string | null; end_date: string; reminders: typeof before }>("op", "task", "edit", report, "--start-date", "none", "--end-date", "2026-12-04");
    expect(edited).toMatchObject({ start_date: null, end_date: "2026-12-04", reminders: before });

    const updateReminders = (rows: typeof before) =>
      json<{ reminders: typeof before }>("op", "task", "edit", report, "--reminders", JSON.stringify(rows));
    expect((await updateReminders([...atStart, ...before])).reminders).toEqual([...atStart, ...before]);
    expect((await updateReminders([])).reminders).toEqual([]);

    await sike("op", "user", "edit", userId, "--name", "Ana M");
    expect(await sike("op", "user", "list")).toContain("Ana M");

    expect(await run(["op", "area", "rm", extra], io())).toBe(0);
    expect(await run(["op", "area", "rm", (await json<{ id: string; name: string }[]>("op", "area", "list")).find((a) => a.name === "Body")?.id ?? ""], io())).toBe(1);
    expect(err.join("")).toContain("the area still has tasks");

    await sike("op", "task", "rm", gym);
    expect(await json<unknown[]>("op", "placement", "list", "--task", gym)).toEqual([]);
  });

  test("task reorder moves a pending task within its area group", async () => {
    await sike("op", "user", "add", "--name", "Ana");
    const a = await sike("op", "task", "add", "--area", "Home", "--name", "a", "--kind", "pending");
    await sike("op", "task", "add", "--area", "Home", "--name", "b", "--kind", "pending");
    await sike("op", "task", "reorder", a, "0");
    expect((await json<{ name: string }[]>("op", "task", "list", "--kind", "pending")).map((t) => t.name)).toEqual(["a", "b"]);
  });

  test("invalid input is refused with a reason", async () => {
    await sike("op", "user", "add", "--name", "Ana");
    expect(await run(["op", "task", "add", "--area", "Body", "--name", "X", "--kind", "date", "--start-date", "2026-12-03", "--start-time", "23:00", "--end-date", "2026-12-04", "--end-time", "01:00"], io())).toBe(1);
    expect(err.join("")).toContain("midnight");
    expect(await run(["op", "task", "add", "--area", "Nope", "--name", "X"], io())).toBe(1);
    expect(await run(["op", "notify", "tick", "--dry-run", "--at", "2026-12-02T99:99"], io())).toBe(2);
    expect(await run(["op", "notify", "tick", "--dry-run", "--at", "2026-12-02T24:00"], io())).toBe(2);
  });

  test("a weekly task add with an invalid placement commits nothing", async () => {
    await sike("op", "user", "add", "--name", "Ana");
    const rev = currentRev(db);
    expect(await run(["op", "task", "add", "--area", "Body", "--name", "Gym", "--kind", "weekly", "--days", "1", "--start", "19:00", "--end", "18:00"], io())).toBe(1);
    expect(err.join("")).toContain("midnight");
    expect(await run(["op", "task", "add", "--area", "Body", "--name", "Gym", "--kind", "weekly"], io())).toBe(1);
    expect(err.join("")).toContain("at least one placement");
    expect(currentRev(db)).toBe(rev);
    expect(await json<unknown[]>("op", "task", "list")).toEqual([]);
  });

  test("week show lists chips and nested blocks for the week of --date", async () => {
    await sike("op", "user", "add", "--name", "Ana");
    await sike("op", "task", "add", "--area", "Body", "--name", "Gym", "--kind", "weekly", "--days", "3", "--start", "06:00", "--end", "07:30");
    await sike("op", "task", "add", "--area", "Work", "--name", "Report", "--kind", "date", "--end-date", "2026-12-03");
    const text = await sike("op", "week", "show", "--date", "2026-12-02");
    expect(text.split("\n")).toEqual([
      "hours 06:00-22:00",
      "2026-11-30",
      "2026-12-01",
      "2026-12-02",
      "  06:00-07:30 Gym (Body)",
      "2026-12-03",
      "  [deadline] Report (Work)",
      "2026-12-04",
      "2026-12-05",
      "2026-12-06",
    ]);
    expect((await json<{ days: unknown[] }>("op", "week", "show")).days).toHaveLength(7);
  });

  test("notify tick and notify test", async () => {
    await sike("op", "user", "add", "--name", "Ana", "--topic", "ana");
    await sike("op", "task", "add", "--area", "Body", "--name", "Gym", "--kind", "weekly", "--days", "3", "--start", "18:00", "--end", "19:30", "--reminders", JSON.stringify(atStart));
    expect(await sike("op", "notify", "tick", "--dry-run", "--at", "2026-12-02T18:03")).toBe("due\t2026-12-02 18:00\tana\t▶ Gym, until 19:30");
    expect(sent).toEqual([]);
    expect(await sike("op", "notify", "tick", "--at", "2026-12-02T18:03")).toStartWith("sent\t");
    expect(await sike("op", "notify", "tick", "--at", "2026-12-02T18:04")).toBe("");
    expect(await sike("op", "notify", "test")).toBe("sent");
    expect(sent.map((s) => s.url)).toEqual(["https://ntfy.test", "https://ntfy.test"]);
  });
});

describe("backup", () => {
  test("snapshots with VACUUM INTO and refuses to overwrite", async () => {
    await sike("op", "user", "add", "--name", "Ana");
    const file = join(mkdtempSync(join(tmpdir(), "sike-backup-")), "snap.sqlite");
    await sike("backup", file);
    expect(existsSync(file)).toBe(true);
    const copy = openDb(file);
    expect(copy.query<{ n: number }, []>("SELECT count(*) AS n FROM areas").get()?.n).toBe(7);
    copy.close();
    expect(await run(["backup", file], io())).toBe(1);
    expect(err.join("")).toContain("refusing to overwrite");
    rmSync(join(file, ".."), { recursive: true, force: true });
  });
});

test("parsers", () => {
  expect(parseDays("wed,1,Mon")).toEqual([1, 3]);
  expect(() => parseDays("funday")).toThrow();
});

test("removed options and invalid reminders leave the task unchanged", async () => {
  await sike("op", "user", "add", "--name", "Ana");
  const task = await sike("op", "task", "add", "--area", "Home", "--name", "Taxes", "--kind", "date", "--end-date", "2026-12-10");
  const edit = ["op", "task", "edit", task];
  const rev = currentRev(db);
  for (const flag of ["notify", "no-notify", "all-day", "warn", "warn-unit", "warn-amount", "notify-start", "notify-end"]) {
    expect(await run([...edit, "--" + flag + "=1"], io())).toBe(2);
  }
  for (const bad of ["{}", "null", "["]) expect(await run([...edit, "--reminders", bad], io())).toBe(2);
  expect(await run([...edit, "--reminders", '[{"amount":0,"unit":"minutes"}]'], io())).toBe(1);
  expect(currentRev(db)).toBe(rev);
});
