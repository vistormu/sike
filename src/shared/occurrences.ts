// expands weekly placements and dated tasks into concrete occurrences for any
// date range. week, upcoming and the ntfy scheduler all read from here.
import { layoutDay, type Placed } from "./layout";
import {
  addDays,
  dateRange,
  formatDate,
  instantToWall,
  isoWeekday,
  toMinutes,
  wallToInstant,
  weekDates,
} from "./time";
import type { ClockTime, LocalDate, Placement, Task, User, WarnUnit } from "./types";
import { datedShape, warnMinutes } from "./validate";

export interface Plan {
  tasks: readonly Task[];
  placements: readonly Placement[];
}

export interface Occurrence {
  key: string;
  task_id: string;
  placement_id: string | null;
  date: LocalDate;
  lane: "timeline" | "chip";
  shape: "weekly" | "event" | "deadline" | "stretch";
  start_time: ClockTime | null;
  end_time: ClockTime | null;
}

// occurrences between from and to (inclusive local dates), sorted by date,
// then untimed before timed, then start time.
export function expandOccurrences(plan: Plan, from: LocalDate, to: LocalDate): Occurrence[] {
  const out: Occurrence[] = [];
  const dates = dateRange(from, to);
  const weekly = new Map(plan.tasks.filter((t) => t.kind === "weekly").map((t) => [t.id, t]));
  for (const p of plan.placements) {
    if (!weekly.has(p.task_id)) continue;
    for (const date of dates) {
      if (!p.weekdays.includes(isoWeekday(date))) continue;
      out.push({
        key: `${p.task_id}:${p.id}:${date}`,
        task_id: p.task_id,
        placement_id: p.id,
        date,
        lane: "timeline",
        shape: "weekly",
        start_time: p.start_time,
        end_time: p.end_time,
      });
    }
  }
  for (const t of plan.tasks) {
    const s = datedShape(t);
    if (!s) continue;
    const base = { task_id: t.id, placement_id: null };
    if (s.shape === "stretch") {
      const a = s.from > from ? s.from : from;
      const b = s.to < to ? s.to : to;
      for (const date of dateRange(a, b)) {
        out.push({ ...base, key: `${t.id}::${date}`, date, lane: "chip", shape: "stretch", start_time: null, end_time: null });
      }
    } else if (s.date >= from && s.date <= to) {
      const timed = s.shape === "event" && s.start !== null;
      out.push({
        ...base,
        key: `${t.id}::${s.date}`,
        date: s.date,
        lane: timed ? "timeline" : "chip",
        shape: s.shape,
        start_time: s.shape === "event" ? s.start : s.time,
        end_time: s.shape === "event" ? s.end : null,
      });
    }
  }
  const order = (o: Occurrence) => (o.lane === "chip" ? -1 : toMinutes(o.start_time ?? "00:00"));
  return out.sort((a, b) =>
    a.date < b.date ? -1 : a.date > b.date ? 1 : order(a) - order(b) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0),
  );
}

export interface HourRange {
  start: number; // first visible hour, 0..23
  end: number; // last visible hour boundary, 1..24
}

export const DEFAULT_HOURS: HourRange = { start: 7, end: 22 };

// 07-22 by default, extended to fit the earliest start and latest end of the
// timeline occurrences, rounded out to the hour.
export function hourRange(occurrences: readonly Occurrence[], base: HourRange = DEFAULT_HOURS): HourRange {
  let { start, end } = base;
  for (const o of occurrences) {
    if (o.lane !== "timeline" || o.start_time === null) continue;
    const s = toMinutes(o.start_time);
    const e = o.end_time === null ? s : toMinutes(o.end_time);
    start = Math.min(start, Math.floor(s / 60));
    end = Math.max(end, Math.ceil(e / 60));
  }
  return { start, end: Math.max(end, start + 1) };
}

export type Block = Occurrence & Pick<Placed, "column" | "columns">;

export interface WeekDay {
  date: LocalDate;
  chips: Occurrence[];
  blocks: Block[];
}

export interface WeekView {
  days: WeekDay[];
  hours: HourRange;
}

// the monday-to-sunday week holding date.
export function buildWeek(plan: Plan, date: LocalDate): WeekView {
  const dates = weekDates(date);
  const all = expandOccurrences(plan, dates[0] ?? date, dates[6] ?? date);
  const days = dates.map((d) => {
    const today = all.filter((o) => o.date === d);
    const timed = today.filter((o) => o.lane === "timeline");
    const placed = new Map(
      layoutDay(
        timed.map((o) => {
          const start = toMinutes(o.start_time ?? "00:00");
          return { id: o.key, start, end: o.end_time === null ? start : toMinutes(o.end_time) };
        }),
      ).map((p) => [p.id, p]),
    );
    return {
      date: d,
      chips: today.filter((o) => o.lane === "chip"),
      blocks: timed.map((o) => {
        const p = placed.get(o.key);
        return { ...o, column: p?.column ?? 0, columns: p?.columns ?? 1 };
      }),
    };
  });
  return { days, hours: hourRange(all) };
}

export interface Due {
  key: string;
  user_id: string;
  task_id: string;
  at: number; // instant in ms
  message: string;
}

export const UNTIMED_NOTIFY = "09:00";

function plural(n: number, unit: WarnUnit): string {
  return n === 1 ? `${n} ${unit.slice(0, -1)}` : `${n} ${unit}`;
}

// notifications due in [from, to] (instants in ms): weekly starts and ends
// with their toggles on, dated starts and deadlines (09:00 when untimed), and
// deadline warnings at each task's lead time.
export function dueNotifications(
  plan: Plan & { users: readonly User[] },
  from: number,
  to: number,
  tz: string,
): Due[] {
  const out: Due[] = [];
  const users = new Set(plan.users.map((u) => u.id));
  const tasks = new Map(plan.tasks.filter((t) => users.has(t.user_id)).map((t) => [t.id, t]));
  const push = (key: string, task: Task, at: number, message: string) => {
    if (at >= from && at <= to) out.push({ key: `${key}:${at}`, user_id: task.user_id, task_id: task.id, at, message });
  };
  const first = addDays(instantToWall(from, tz).date, -1);
  const last = addDays(instantToWall(to, tz).date, 1);
  const live: Plan = { tasks: [...tasks.values()], placements: plan.placements };
  for (const o of expandOccurrences(live, first, last)) {
    const task = tasks.get(o.task_id);
    if (!task || o.shape !== "weekly") continue;
    const p = plan.placements.find((x) => x.id === o.placement_id);
    if (!p) continue;
    if (p.notify_start) {
      push(`ws:${p.id}`, task, wallToInstant(o.date, toMinutes(p.start_time), tz), `▶ ${task.name}, until ${p.end_time}`);
    }
    if (p.notify_end) push(`we:${p.id}`, task, wallToInstant(o.date, toMinutes(p.end_time), tz), `■ ${task.name} ended`);
  }
  for (const task of tasks.values()) {
    // a broken stored task must not stop other reminders
    try {
      datedDue(task, tz, push);
    } catch {}
  }
  // stable: a placement's start stays before its end even at the same instant
  return out.sort((a, b) => a.at - b.at);
}

function datedDue(task: Task, tz: string, push: (key: string, task: Task, at: number, message: string) => void) {
  const s = datedShape(task);
  if (!s) return;
  const date = s.shape === "stretch" ? s.from : s.date;
  const time = (s.shape === "deadline" ? s.time : s.shape === "event" ? s.start : null) ?? UNTIMED_NOTIFY;
  const anchor = wallToInstant(date, toMinutes(time), tz);
  if (task.notify) {
    const message =
      s.shape === "deadline"
        ? `⚑ ${task.name} due ${s.time ?? "today"}`
        : s.shape === "event"
          ? `▶ ${task.name}${s.end ? `, until ${s.end}` : ""}`
          : `▶ ${task.name}, until ${formatDate(s.to)}`;
    push(`ds:${task.id}`, task, anchor, message);
  }
  if (task.warn_amount !== null && task.warn_unit !== null) {
    const lead = warnMinutes(task.warn_amount, task.warn_unit);
    const at =
      task.warn_unit === "days" || task.warn_unit === "weeks"
        ? wallToInstant(addDays(date, -lead / 1440), toMinutes(time), tz)
        : anchor - lead * 60_000;
    if (!Number.isFinite(at)) throw new Error(`task ${task.id}: unrepresentable warning`);
    push(`dw:${task.id}`, task, at, `⚑ ${task.name} due in ${plural(task.warn_amount, task.warn_unit)}`);
  }
}
