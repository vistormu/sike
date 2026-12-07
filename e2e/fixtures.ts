import { type ChildProcess, execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test as base } from "@playwright/test";

const TZ = "Europe/Madrid";
const CLI = join(process.cwd(), "build/cli/index.js");
const SERVER = join(process.cwd(), "build/server/index.js");

export interface Task { id: string; name: string; kind: string; area_id: string; position: number;
  start_date: string | null; end_date: string | null; start_time: string | null; end_time: string | null }

export interface Sike {
  url: string;
  // run `sike op ...` against this server's database.
  op: (...args: string[]) => string;
  json: <T = unknown>(...args: string[]) => T;
  tasks: (user?: string) => Task[];
  today: string;
  shift: (days: number) => string;
}

function todayInTz(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date());
}

function shift(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// realistic data for two people, dates relative to today.
function seed(op: Sike["op"], today: string, full: boolean) {
  const at = (n: number) => shift(today, n);
  op("user", "add", "--name", "You", "--emoji", "🦊", "--topic", "habits-you");
  op("user", "add", "--name", "Ana", "--emoji", "🌿", "--topic", "habits-ana");
  if (!full) return;
  const t = (...a: string[]) => op("task", "add", "--user", "You", ...a);
  const weekly = (name: string, area: string, days: string, start: string, end: string) =>
    t("--name", name, "--area", area, "--kind", "weekly", "--days", days, "--start", start, "--end", end);
  weekly("Morning routine", "Self", "mon,tue,wed,thu,fri,sat,sun", "08:00", "08:30");
  weekly("Work", "Work", "mon,tue,wed,thu,fri", "09:00", "17:00");
  weekly("Gym", "Body", "mon,wed", "18:00", "19:30");
  weekly("Climbing", "Fun", "thu", "19:00", "21:00");
  weekly("Free time", "Home", "sat", "16:00", "20:00");
  weekly("Free time", "Home", "sun", "10:00", "13:00");
  t("--name", "Dentist", "--area", "Admin", "--kind", "date", "--start-date", at(1), "--start-time", "11:00", "--end-date", at(1), "--end-time", "12:00");
  t("--name", "Taxes", "--area", "Body", "--kind", "date", "--end-date", at(2));
  t("--name", "Renew passport", "--area", "Self", "--kind", "date", "--end-date", at(20));
  t("--name", "Trip to Lisbon", "--area", "Work", "--kind", "date", "--start-date", at(21), "--end-date", at(25));
  t("--name", "Mom's birthday", "--area", "Fun", "--kind", "date", "--start-date", at(30), "--end-date", at(30));
  t("--name", "Report", "--area", "Admin", "--kind", "date", "--end-date", today, "--end-time", "14:00");
  t("--name", "Ana's birthday", "--area", "Fun", "--kind", "date", "--start-date", today, "--end-date", today);
  for (const [name, n] of [["Old receipt", -3], ["Return keys", -5], ["Pay rent", -9]] as const) {
    t("--name", name, "--area", "Admin", "--kind", "date", "--end-date", at(n));
  }
  for (const [name, area] of [["Book haircut", "Self"], ["Return package", "Admin"], ["Call the bank", "Admin"],
    ["Fix bike", "Home"], ["Answer Ana's email", "Social"]] as const) t("--name", name, "--area", area, "--kind", "pending");
  for (const [name, area] of [["Read Dune", "Self"], ["Try climbing", "Body"], ["Build a desk", "Home"],
    ["Learn piano", "Fun"], ["Visit Lisbon", "Fun"], ["Draw a comic", "Fun"]] as const) {
    t("--name", name, "--area", area, "--kind", "someday");
  }
}

interface Fixtures { sike: Sike; empty: Sike; app: Page }
interface Options { }

// the server binds port 0 and logs the port it got (no free-port race); setup
// fails fast if it exits or says nothing for 15s.
function listening(child: ChildProcess): Promise<string> {
  return new Promise((resolve, reject) => {
    let out = "";
    const timer = setTimeout(() => done(new Error(`sike server did not start: ${out}`)), 15_000);
    const done = (err: Error | null, url?: string) => {
      clearTimeout(timer);
      child.stdout?.off("data", onData);
      child.off("exit", onExit);
      if (err) reject(err); else resolve(url!);
    };
    const onData = (chunk: Buffer) => {
      out += chunk.toString();
      const m = /sike on (http:\/\/\S+)/.exec(out);
      if (m) done(null, m[1]);
    };
    const onExit = (code: number | null) => done(new Error(`sike server exited (${code}) before it was ready: ${out}`));
    child.stdout?.on("data", onData);
    child.on("exit", onExit);
  });
}

function exited(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise(resolve => { child.once("exit", () => resolve()); child.kill(); });
}

async function start(full: boolean): Promise<{ sike: Sike; stop: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), "sike-e2e-"));
  const db = join(dir, "sike.sqlite");
  const env = { ...process.env, SIKE_DB: db, SIKE_TZ: TZ, SIKE_STATIC_DIR: "./dist", PORT: "0", HOST: "127.0.0.1" };
  delete env.SIKE_NTFY_URL;
  const op = (...args: string[]) => execFileSync("bun", [CLI, "op", ...args], { env, encoding: "utf8" }).trim();
  const today = todayInTz();
  let child: ChildProcess | undefined;
  const stop = async () => { if (child) await exited(child); rmSync(dir, { recursive: true, force: true }); };
  try {
    seed(op, today, full);
    child = spawn("bun", [SERVER], { env, stdio: ["ignore", "pipe", "inherit"] });
    const url = await listening(child);
    const json = <T,>(...args: string[]) => JSON.parse(op(...args, "--json")) as T;
    const sike: Sike = {
      url, op, json, today, shift: n => shift(today, n),
      tasks: (user = "You") => json<Task[]>("task", "list", "--user", user),
    };
    return { sike, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}

export const test = base.extend<Fixtures & Options>({
  // a seeded server: two people, ana has a full realistic week.
  sike: async ({}, use) => {
    const { sike, stop } = await start(true);
    await use(sike);
    await stop();
  },
  // two people with default areas and nothing else.
  empty: async ({}, use) => {
    const { sike, stop } = await start(false);
    await use(sike);
    await stop();
  },
  // a page already signed in as You.
  app: async ({ page, sike }, use) => {
    await page.goto(sike.url);
    await page.getByRole("button", { name: /You/ }).click();
    await expect(link(page, "/week")).toBeVisible();
    await use(page);
  },
});

export { expect };

export const isPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 768;

// poll the server (through the cli) until a predicate over its tasks holds.
export async function converges(sike: Sike, ok: (tasks: Task[]) => boolean) {
  await expect.poll(() => ok(sike.tasks()), { timeout: 15_000 }).toBe(true);
}

export const link = (page: Page, href: string) => page.locator(`a[href="${href}"]:visible`);

export async function newTask(page: Page) {
  await (isPhone(page) ? page.getByRole("button", { name: "new task" }) : page.getByRole("button", { name: "+ New task" })).click();
}

// a form is open when its name field is on screen.
export const taskForm = (page: Page) => page.locator("form").filter({ has: page.getByRole("heading", { name: /^task$/i }) });

// create a task from the open form: name, area, when.
export async function fillTask(page: Page, name: string, area: string, when: string) {
  const form = taskForm(page);
  await form.getByRole("textbox").first().fill(name);
  await form.getByRole("button", { name: new RegExp(`^(✓ )?${area}$`) }).click();
  await form.getByRole("group", { name: "When" }).getByRole("button", { name: when, exact: true }).click();
}
