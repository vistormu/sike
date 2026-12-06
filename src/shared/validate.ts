// record validation shared by client, server and cli. every check returns a
// plain-language reason instead of throwing.
import { isClockTime, isLocalDate, toMinutes } from "./time";
import {
  AREA_COLORS,
  type Area,
  type AreaColor,
  type Placement,
  type Records,
  type Result,
  type Table,
  TASK_KINDS,
  type Task,
  type TaskKind,
  type User,
  WARN_UNITS,
  type Weekday,
  type WarnUnit,
} from "./types";

const FIELDS: { [K in Table]: readonly (keyof Records[K])[] } = {
  users: ["id", "name", "emoji", "ntfy_topic"],
  areas: ["id", "user_id", "name", "color", "position"],
  tasks: [
    "id",
    "user_id",
    "area_id",
    "name",
    "position",
    "kind",
    "start_date",
    "start_time",
    "end_date",
    "end_time",
    "all_day",
    "notify",
    "warn_amount",
    "warn_unit",
  ],
  placements: ["id", "task_id", "weekdays", "start_time", "end_time", "notify_start", "notify_end"],
};

export function fieldsOf<K extends Table>(table: K): readonly (keyof Records[K])[] {
  return FIELDS[table];
}

class Invalid extends Error {}

const fail = (reason: string): never => {
  throw new Invalid(reason);
};

function record(value: unknown, table: Table): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail("not an object");
  const obj = value as Record<string, unknown>;
  const allowed = new Set<string>(FIELDS[table] as readonly string[]);
  for (const key of Object.keys(obj)) if (!allowed.has(key)) fail(`unknown field ${key}`);
  return obj;
}

function str(obj: Record<string, unknown>, key: string, opts: { empty?: boolean; max?: number } = {}): string {
  const v = obj[key];
  if (typeof v !== "string") return fail(`${key} must be a string`);
  const max = opts.max ?? 200;
  if (!opts.empty && v.trim() === "") fail(`${key} is required`);
  if (v.length > max) fail(`${key} is too long`);
  return v;
}

function int(obj: Record<string, unknown>, key: string): number {
  const v = obj[key];
  if (typeof v !== "number" || !Number.isSafeInteger(v)) return fail(`${key} must be an integer`);
  return v;
}

function bool(obj: Record<string, unknown>, key: string): boolean {
  const v = obj[key];
  if (typeof v !== "boolean") return fail(`${key} must be true or false`);
  return v;
}

function oneOf<T extends string>(obj: Record<string, unknown>, key: string, values: readonly T[]): T {
  const v = obj[key];
  if (typeof v !== "string" || !(values as readonly string[]).includes(v)) {
    return fail(`${key} must be one of ${values.join(", ")}`);
  }
  return v as T;
}

function nullable<T>(obj: Record<string, unknown>, key: string, check: (v: unknown) => v is T, what: string): T | null {
  const v = obj[key];
  if (v === null || v === undefined) return null;
  if (!check(v)) return fail(`${key} must be ${what}`);
  return v;
}

function guard<T>(fn: () => T): Result<T> {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    if (e instanceof Invalid) return { ok: false, error: e.message };
    throw e;
  }
}

export function validateUser(value: unknown): Result<User> {
  return guard(() => {
    const o = record(value, "users");
    return {
      id: str(o, "id"),
      name: str(o, "name", { max: 60 }),
      emoji: str(o, "emoji", { max: 16 }),
      ntfy_topic: ntfyTopic(str(o, "ntfy_topic", { empty: true, max: 64 })),
    };
  });
}

function ntfyTopic(topic: string): string {
  if (topic !== "" && !/^[A-Za-z0-9_-]+$/.test(topic)) fail("ntfy_topic may hold only letters, digits, _ and -");
  return topic;
}

export function validateArea(value: unknown): Result<Area> {
  return guard(() => {
    const o = record(value, "areas");
    return {
      id: str(o, "id"),
      user_id: str(o, "user_id"),
      name: str(o, "name", { max: 60 }),
      color: oneOf<AreaColor>(o, "color", AREA_COLORS),
      position: int(o, "position"),
    };
  });
}

export function isWeekdays(value: unknown): value is Weekday[] {
  if (!Array.isArray(value) || value.length === 0) return false;
  let last = 0;
  for (const d of value) {
    if (typeof d !== "number" || !Number.isInteger(d) || d < 1 || d > 7 || d <= last) return false;
    last = d;
  }
  return true;
}

// a same-day span: start < end, inside 00:00..24:00. nothing crosses midnight.
function span(start: string, end: string, what: string) {
  if (toMinutes(start) >= toMinutes(end)) fail(`${what} must start before it ends (nothing crosses midnight)`);
}

export function validatePlacement(value: unknown): Result<Placement> {
  return guard(() => {
    const o = record(value, "placements");
    if (!isWeekdays(o.weekdays)) fail("weekdays must be a non-empty sorted list of unique days 1..7");
    if (!isClockTime(o.start_time)) fail("start_time must be HH:MM from 00:00 to 23:59");
    if (!isClockTime(o.end_time, true)) fail("end_time must be HH:MM from 00:01 to 24:00");
    const placement: Placement = {
      id: str(o, "id"),
      task_id: str(o, "task_id"),
      weekdays: [...(o.weekdays as Weekday[])],
      start_time: o.start_time as string,
      end_time: o.end_time as string,
      notify_start: bool(o, "notify_start"),
      notify_end: bool(o, "notify_end"),
    };
    span(placement.start_time, placement.end_time, "a placement");
    return placement;
  });
}

const isDate = (v: unknown): v is string => isLocalDate(v);
const isStartTime = (v: unknown): v is string => isClockTime(v);
const isEndTime = (v: unknown): v is string => isClockTime(v, true);
const isPositiveInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v) && v > 0;
const isWarnUnit = (v: unknown): v is WarnUnit => typeof v === "string" && (WARN_UNITS as readonly string[]).includes(v);

export const WARN_UNIT_MINUTES: Record<WarnUnit, number> = { minutes: 1, hours: 60, days: 1440, weeks: 10080 };
export const MAX_WARN_MINUTES = 366 * 1440;

export function warnMinutes(amount: number, unit: WarnUnit): number {
  return amount * WARN_UNIT_MINUTES[unit];
}

export function validateTask(value: unknown): Result<Task> {
  return guard(() => {
    const o = record(value, "tasks");
    const task: Task = {
      id: str(o, "id"),
      user_id: str(o, "user_id"),
      area_id: str(o, "area_id"),
      name: str(o, "name"),
      position: int(o, "position"),
      kind: oneOf<TaskKind>(o, "kind", TASK_KINDS),
      start_date: nullable(o, "start_date", isDate, "a date YYYY-MM-DD"),
      start_time: nullable(o, "start_time", isStartTime, "HH:MM from 00:00 to 23:59"),
      end_date: nullable(o, "end_date", isDate, "a date YYYY-MM-DD"),
      end_time: nullable(o, "end_time", isEndTime, "HH:MM from 00:01 to 24:00"),
      all_day: bool(o, "all_day"),
      notify: bool(o, "notify"),
      warn_amount: nullable(o, "warn_amount", isPositiveInt, "a positive integer"),
      warn_unit: nullable(o, "warn_unit", isWarnUnit, `one of ${WARN_UNITS.join(", ")}`),
    };
    if ((task.warn_amount === null) !== (task.warn_unit === null)) fail("warn_amount and warn_unit go together");
    if (task.warn_amount !== null && task.warn_unit !== null && warnMinutes(task.warn_amount, task.warn_unit) > MAX_WARN_MINUTES) {
      fail("a warning can come at most a year before");
    }
    if (task.kind === "date") checkDated(task);
    else checkUndated(task);
    return task;
  });
}

function checkUndated(t: Task) {
  if (t.start_date || t.start_time || t.end_date || t.end_time) fail(`a ${t.kind} task has no dates or times`);
  if (t.all_day || t.notify || t.warn_amount !== null) fail(`a ${t.kind} task has no all_day, notify or warning`);
}

function checkDated(t: Task) {
  if (!t.start_date && !t.end_date) fail("a dated task needs a start or an end date");
  if (t.start_time && !t.start_date) fail("start_time needs a start_date");
  if (t.end_time && !t.end_date) fail("end_time needs an end_date");
  if (t.all_day && (t.start_time || t.end_time)) fail("an all-day task has no times");
  if (t.start_time === "24:00") fail("24:00 is valid only as an end time");
  if (!t.start_date || !t.end_date) return; // a deadline: only a start or only an end
  if (t.start_date > t.end_date) fail("start_date must not be after end_date");
  if (t.start_date < t.end_date) {
    if (t.start_time || t.end_time) fail("a multi-day stretch has no times (nothing crosses midnight)");
    return;
  }
  if (!t.start_time !== !t.end_time) fail("a timed task needs both a start and an end time");
  if (t.start_time && t.end_time) span(t.start_time, t.end_time, "a timed task");
}

export function validateRecord<K extends Table>(table: K, value: unknown): Result<Records[K]> {
  const validators: { [T in Table]: (v: unknown) => Result<Records[T]> } = {
    users: validateUser,
    areas: validateArea,
    tasks: validateTask,
    placements: validatePlacement,
  };
  return validators[table](value) as Result<Records[K]>;
}

// the shape of a dated task.
export type DatedShape =
  | { shape: "deadline"; date: string; time: string | null }
  | { shape: "event"; date: string; start: string | null; end: string | null }
  | { shape: "stretch"; from: string; to: string };

// only a start or only an end is a deadline; both sides behave the same.
export function datedShape(t: Task): DatedShape | null {
  if (t.kind !== "date") return null;
  if (t.start_date && t.end_date) {
    if (t.start_date < t.end_date) return { shape: "stretch", from: t.start_date, to: t.end_date };
    return { shape: "event", date: t.start_date, start: t.start_time, end: t.end_time };
  }
  const date = t.start_date ?? t.end_date;
  if (!date) return null;
  return { shape: "deadline", date, time: t.start_date ? t.start_time : t.end_time };
}
