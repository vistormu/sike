// sike cli: --version, serve, backup, and op commands over the domain services.
import type { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { version as packageVersion } from "../../package.json";
import { fromMinutes, instantToWall, isClockTime, isLocalDate, todayIn, toMinutes, wallToInstant } from "../shared/time";
import type { Task, TaskKind, Weekday } from "../shared/types";
import { TASK_KINDS } from "../shared/types";
import { openDb } from "../server/db";
import { migrateV1 } from "../server/migrate-v1";
import { parseEnv } from "../server/env";
import { serve } from "../server/serve";
import { type Ntfy, sendTest, tick } from "../server/ntfy";
import * as svc from "../server/services";

declare const SIKE_BUILD_VERSION: string | undefined;

// injected at build time with bun build --define; package.json in dev.
export const VERSION: string = typeof SIKE_BUILD_VERSION === "string" ? SIKE_BUILD_VERSION : packageVersion;

export interface Io {
  env: Record<string, string | undefined>;
  out: (line: string) => void;
  err: (line: string) => void;
  db?: Database; // tests pass an in-memory db
  now?: () => number;
  fetch?: Ntfy["fetch"];
}

const USAGE = `usage:
  sike --version
  sike serve
  sike backup <file>
  sike migrate-v1 <from-v1.db> <to-new.db>
  sike op user list|add|edit|rm
  sike op area list|add|edit|rm
  sike op task list|add|edit|rm|reorder
    add/edit: --reminders '[{"amount":0,"unit":"minutes","enabled":true}]' (use [] to clear)
  sike op placement list|add|rm
  sike op week show [--date YYYY-MM-DD]
  sike op notify tick [--dry-run] [--at YYYY-MM-DDTHH:MM]
  sike op notify test`;

class UsageError extends Error {}

const BOOLEANS = new Set(["json", "dry-run"]);

const VALUE_FLAGS = new Set([
  "user", "area", "task", "name", "emoji", "topic", "color", "position", "kind", "date", "at",
  "days", "start", "end", "start-date", "end-date", "start-time", "end-time", "reminders",
]);

interface Args {
  pos: string[];
  flags: Map<string, string | boolean>;
}

export function parseArgs(argv: readonly string[]): Args {
  const pos: string[] = [];
  const flags = new Map<string, string | boolean>();
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? "";
    if (!a.startsWith("--")) {
      pos.push(a);
      continue;
    }
    const [rawKey, inline] = a.slice(2).split(/=(.*)/s, 2) as [string, string | undefined];
    if (BOOLEANS.has(rawKey)) flags.set(rawKey, inline === undefined ? true : inline !== "false");
    else if (rawKey.startsWith("no-") && BOOLEANS.has(rawKey.slice(3))) flags.set(rawKey.slice(3), false);
    else if (!VALUE_FLAGS.has(rawKey)) throw new UsageError(`unknown option --${rawKey}`);
    else if (inline !== undefined) flags.set(rawKey, inline);
    else {
      const next = argv[i + 1];
      if (next === undefined) throw new UsageError(`--${rawKey} needs a value`);
      flags.set(rawKey, next);
      i++;
    }
  }
  return { pos, flags };
}

function str(args: Args, key: string): string | undefined {
  const v = args.flags.get(key);
  if (v === undefined) return undefined;
  if (typeof v !== "string") throw new UsageError(`--${key} needs a value`);
  return v;
}

function need(args: Args, key: string): string {
  const v = str(args, key);
  if (v === undefined) throw new UsageError(`--${key} is required`);
  return v;
}

// "" or "none" clears a nullable field.
function nullable(args: Args, key: string): string | null | undefined {
  const v = str(args, key);
  return v === undefined ? undefined : v === "" || v === "none" ? null : v;
}

const DAY_NAMES = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

export function parseDays(value: string): Weekday[] {
  const days = value.split(",").map((d) => {
    const s = d.trim().toLowerCase();
    const n = /^[1-7]$/.test(s) ? Number(s) : DAY_NAMES.indexOf(s.slice(0, 3)) + 1;
    if (n < 1) throw new UsageError(`unknown day ${d}`);
    return n as Weekday;
  });
  return [...new Set(days)].sort((a, b) => a - b);
}

function parseReminders(value: string): Task["reminders"] {
  try {
    const rows: unknown = JSON.parse(value);
    if (Array.isArray(rows)) return rows; // domain services validate each row before writing
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new UsageError("--reminders needs a JSON array");
}

function defined<T extends object>(obj: T): Partial<T> {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}

function taskFields(args: Args) {
  const kind = str(args, "kind");
  if (kind !== undefined && !(TASK_KINDS as readonly string[]).includes(kind)) {
    throw new UsageError(`--kind must be one of ${TASK_KINDS.join(", ")}`);
  }
  const reminders = str(args, "reminders");
  return defined({
    name: str(args, "name"),
    kind: kind as TaskKind | undefined,
    start_date: nullable(args, "start-date"),
    start_time: nullable(args, "start-time"),
    end_date: nullable(args, "end-date"),
    end_time: nullable(args, "end-time"),
    reminders: reminders === undefined ? undefined : parseReminders(reminders),
  });
}

function placementFields(args: Args): svc.NewPlacement {
  return {
    weekdays: parseDays(need(args, "days")),
    start_time: need(args, "start"),
    end_time: need(args, "end"),
  };
}

function cmd(args: Args, n: number): string {
  const v = args.pos[n];
  if (v === undefined) throw new UsageError(USAGE);
  return v;
}

export async function run(argv: readonly string[], io: Io): Promise<number> {
  if (argv.length === 1 && argv[0] === "--version") {
    io.out(VERSION);
    return 0;
  }
  try {
    const args = parseArgs(argv);
    const top = cmd(args, 0);
    const env = parseEnv(io.env);
    if (top === "serve") {
      serve(env, io.out);
      return 0;
    }
    if (top === "migrate-v1") {
      const from = cmd(args, 1);
      const to = cmd(args, 2);
      const n = migrateV1(from, to);
      io.out(`migrated ${n.users} users, ${n.areas} areas, ${n.tasks} tasks, ${n.placements} placements to ${to}`);
      return 0;
    }
    if (top !== "backup" && top !== "op") throw new UsageError(USAGE);
    const db = io.db ?? openDb(env.db);
    try {
      if (top === "backup") return backup(db, cmd(args, 1), io);
      const ntfy: Ntfy = { url: env.ntfyUrl, token: env.ntfyToken, fetch: io.fetch ?? ((u, i) => fetch(u, i)) };
      return await op(db, args, io, { tz: env.tz, now: io.now?.() ?? Date.now(), ntfy });
    } finally {
      if (!io.db) db.close();
    }
  } catch (e) {
    if (e instanceof UsageError) {
      io.err(e.message);
      return 2;
    }
    io.err(e instanceof Error ? e.message : String(e));
    return 1;
  }
}

function backup(db: Database, file: string, io: Io): number {
  if (existsSync(file)) {
    io.err(`${file} exists: refusing to overwrite`);
    return 1;
  }
  db.query("VACUUM INTO ?").run(file);
  io.out(`backed up to ${file}`);
  return 0;
}

interface Ctx {
  tz: string;
  now: number;
  ntfy: Ntfy;
}

async function op(db: Database, args: Args, io: Io, ctx: Ctx): Promise<number> {
  const [, noun, verb] = args.pos;
  if (args.flags.has("reminders") && !(noun === "task" && (verb === "add" || verb === "edit"))) {
    throw new UsageError("--reminders belongs to task add or edit");
  }
  const json = args.flags.get("json") === true;
  const print = (rows: object[], line: (row: never) => string) => {
    if (json) io.out(JSON.stringify(rows, null, 2));
    else for (const r of rows) io.out(line(r as never));
  };
  const one = (row: object, line: string) => io.out(json ? JSON.stringify(row, null, 2) : line);
  const user = () => svc.findUser(db, str(args, "user"));
  const target = () => cmd(args, 3);

  switch (`${noun} ${verb}`) {
    case "user list":
      print(svc.listUsers(db), (u: { id: string; name: string; emoji: string; ntfy_topic: string }) =>
        [u.id, u.emoji, u.name, u.ntfy_topic].join("\t"),
      );
      return 0;
    case "user add": {
      const u = svc.addUser(db, { name: need(args, "name"), ...defined({ emoji: str(args, "emoji"), ntfy_topic: str(args, "topic") }) });
      one(u, u.id);
      return 0;
    }
    case "user edit": {
      const u = svc.findUser(db, target());
      const fields = defined({ name: str(args, "name"), emoji: str(args, "emoji"), ntfy_topic: str(args, "topic") });
      one(svc.editUser(db, u.id, fields), u.id);
      return 0;
    }
    case "user rm":
      svc.removeUser(db, svc.findUser(db, target()).id);
      return 0;
    case "area list":
      print(svc.listAreas(db, user().id), (a: { id: string; name: string; color: string }) => [a.id, a.color, a.name].join("\t"));
      return 0;
    case "area add": {
      const color = str(args, "color") as never;
      const a = svc.addArea(db, { user_id: user().id, name: need(args, "name"), ...defined({ color }) });
      one(a, a.id);
      return 0;
    }
    case "area edit": {
      const position = str(args, "position");
      const fields = defined({
        name: str(args, "name"),
        color: str(args, "color") as never,
        position: position === undefined ? undefined : Number(position),
      });
      one(svc.editArea(db, svc.getArea(db, target()).id, fields), target());
      return 0;
    }
    case "area rm":
      svc.removeArea(db, target());
      return 0;
    case "task list": {
      const u = user();
      const kind = str(args, "kind") as TaskKind | undefined;
      const areas = new Map(svc.listAreas(db, u.id).map((a) => [a.id, a.name]));
      print(svc.listTasks(db, u.id, kind), (t: Task) => [t.id, t.kind, areas.get(t.area_id) ?? "?", t.name, describe(t)].join("\t"));
      return 0;
    }
    case "task add": {
      const u = user();
      const fields = taskFields(args);
      const kind = fields.kind ?? "pending";
      const placements = args.flags.has("days") ? [placementFields(args)] : [];
      const t = svc.addTask(
        db,
        { ...fields, user_id: u.id, area_id: svc.findArea(db, u.id, need(args, "area")).id, name: need(args, "name"), kind },
        placements,
      );
      one(t, t.id);
      return 0;
    }
    case "task edit": {
      const t = svc.getTask(db, target());
      const area = str(args, "area");
      const fields = { ...taskFields(args), ...(area ? { area_id: svc.findArea(db, t.user_id, area).id } : {}) };
      one(svc.editTask(db, t.id, fields), t.id);
      return 0;
    }
    case "task rm":
      svc.removeTask(db, target());
      return 0;
    case "task reorder": {
      const index = Number(cmd(args, 4));
      if (!Number.isInteger(index) || index < 0) throw new UsageError("usage: sike op task reorder <task> <index>");
      print(svc.reorderTask(db, target(), index), (t: Task) => [t.id, t.position, t.name].join("\t"));
      return 0;
    }
    case "placement list":
      print(svc.listPlacements(db, need(args, "task")), (p: svc.NewPlacement & { id: string }) =>
        [p.id, p.weekdays.join(","), `${p.start_time}-${p.end_time}`].join("\t"),
      );
      return 0;
    case "placement add": {
      const p = svc.addPlacement(db, svc.getTask(db, need(args, "task")).id, placementFields(args));
      one(p, p.id);
      return 0;
    }
    case "placement rm":
      svc.removePlacement(db, target());
      return 0;
    case "week show":
      return weekShow(db, args, io, ctx, user().id, json);
    case "notify tick":
      return notifyTick(db, args, io, ctx, json);
    case "notify test": {
      const error = await sendTest(ctx.ntfy, user());
      if (error) {
        io.err(error);
        return 1;
      }
      io.out("sent");
      return 0;
    }
    default:
      throw new UsageError(USAGE);
  }
}

function describe(t: Task): string {
  if (t.kind !== "date") return "";
  const side = (d: string | null, time: string | null) => (d ? (time ? `${d} ${time}` : d) : "");
  return [side(t.start_date, t.start_time), side(t.end_date, t.end_time)].filter(Boolean).join(" -> ");
}

function weekShow(db: Database, args: Args, io: Io, ctx: Ctx, userId: string, json: boolean): number {
  const date = str(args, "date") ?? todayIn(ctx.tz, ctx.now);
  if (!isLocalDate(date)) throw new UsageError("--date takes YYYY-MM-DD");
  const { view, tasks, areas } = svc.week(db, userId, date);
  if (json) {
    io.out(JSON.stringify(view, null, 2));
    return 0;
  }
  const label = (taskId: string) => {
    const t = tasks.get(taskId);
    return t ? `${t.name} (${areas.get(t.area_id)?.name ?? "?"})` : taskId;
  };
  io.out(`hours ${fromMinutes(view.hours.start * 60)}-${fromMinutes(view.hours.end * 60)}`);
  for (const day of view.days) {
    io.out(day.date);
    for (const c of day.chips) io.out(`  [${c.shape}${c.start_time ? ` ${c.start_time}` : ""}] ${label(c.task_id)}`);
    for (const b of day.blocks) {
      const col = b.columns > 1 ? ` ${b.column + 1}/${b.columns}` : "";
      io.out(`  ${b.start_time}-${b.end_time ?? ""}${col} ${label(b.task_id)}`);
    }
  }
  return 0;
}

async function notifyTick(db: Database, args: Args, io: Io, ctx: Ctx, json: boolean): Promise<number> {
  let now = ctx.now;
  const at = str(args, "at");
  if (at !== undefined) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(at);
    if (!m?.[1] || !m[2] || !isLocalDate(m[1]) || !isClockTime(m[2])) throw new UsageError("--at takes YYYY-MM-DDTHH:MM");
    now = wallToInstant(m[1], toMinutes(m[2]), ctx.tz);
  }
  const dryRun = args.flags.get("dry-run") === true;
  if (!dryRun && !ctx.ntfy.url) throw new Error("SIKE_NTFY_URL is not set");
  const r = await tick(db, ctx.ntfy, ctx.tz, now, dryRun);
  if (json) {
    io.out(JSON.stringify(r, null, 2));
    return r.failed.length ? 1 : 0;
  }
  for (const d of r.due) {
    const state = dryRun ? "due" : r.sent.includes(d.key) ? "sent" : "failed";
    const wall = instantToWall(d.at, ctx.tz);
    io.out([state, `${wall.date} ${wall.time}`, d.topic, d.message].join("\t"));
  }
  return r.failed.length ? 1 : 0;
}

if (import.meta.main) {
  process.exitCode = await run(Bun.argv.slice(2), {
    env: process.env,
    out: (line) => console.log(line),
    err: (line) => console.error(line),
  });
}
