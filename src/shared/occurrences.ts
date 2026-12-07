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
import { datedShape, MAX_WARN_MINUTES, warnMinutes } from "./validate";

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

// Days and weeks keep local wall time across DST; minutes and hours use elapsed time.
export function dueNotifications(plan: Plan & { users: readonly User[] }, from: number, to: number, tz: string): Due[] {
  const out = new Map<string, Due>();
  const users = new Set(plan.users.map((u) => u.id));
  const tasks = new Map(plan.tasks.filter((t) => users.has(t.user_id)).map((t) => [t.id, t]));

  function schedule(task: Task, date: string, time: string, reminder: Task["reminders"][number], prefix: string, message: string) {
    const lead = warnMinutes(reminder.amount, reminder.unit);
    if (!Number.isSafeInteger(lead) || lead < 0 || lead > MAX_WARN_MINUTES) return;
    const calendar = reminder.unit === "days" || reminder.unit === "weeks";
    const at = calendar
      ? wallToInstant(addDays(date, -lead / 1440), toMinutes(time), tz)
      : wallToInstant(date, toMinutes(time), tz) - lead * 60_000;
    if (at < from || at > to) return;
    const key = `${prefix}:${at}`;
    out.set(key, { key, user_id: task.user_id, task_id: task.id, at, message });
  }

  for (const p of plan.placements) {
    const task = tasks.get(p.task_id);
    if (task?.kind !== "weekly") continue;
    for (const r of task.reminders) {
      if (!r.enabled) continue;
      const lead = warnMinutes(r.amount, r.unit);
      if (!Number.isSafeInteger(lead) || lead < 0 || lead > MAX_WARN_MINUTES) continue;
      const first = instantToWall(from + lead * 60_000, tz).date;
      const last = instantToWall(to + lead * 60_000, tz).date;
      // Include adjacent dates for calendar offsets across a clock transition.
      for (const date of dateRange(addDays(first, -1), addDays(last, 1))) {
        if (!p.weekdays.includes(isoWeekday(date))) continue;
        const key = lead === 0 ? `ws:${p.id}` : `ww:${p.id}:${date}`;
        const message = lead === 0 ? `▶ ${task.name}, until ${p.end_time}` : `▶ ${task.name} starts in ${plural(r.amount, r.unit)}`;
        schedule(task, date, p.start_time, r, key, message);
      }
    }
  }

  for (const task of tasks.values()) {
    const shape = datedShape(task);
    if (!shape) continue;
    const date = shape.shape === "stretch" ? shape.from : shape.date;
    const time = (shape.shape === "event" ? shape.start : shape.shape === "deadline" ? shape.time : null) ?? UNTIMED_NOTIFY;
    for (const r of task.reminders) {
      if (!r.enabled) continue;
      let message: string;
      if (r.amount > 0) message = `⚑ ${task.name} due in ${plural(r.amount, r.unit)}`;
      else if (shape.shape === "deadline") message = `⚑ ${task.name} due ${shape.time ?? "today"}`;
      else if (shape.shape === "stretch") message = `▶ ${task.name}, until ${formatDate(shape.to)}`;
      else message = `▶ ${task.name}${shape.end ? `, until ${shape.end}` : ""}`;
      schedule(task, date, time, r, `${r.amount === 0 ? "ds" : "dw"}:${task.id}`, message);
    }
  }
  return [...out.values()].sort((a, b) => a.at - b.at);
}
