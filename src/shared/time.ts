// wall-clock time core: civil dates, clock times, and dst-safe conversion
// between wall-clock time in a zone and instants, via Intl.DateTimeFormat.
import type { ClockTime, LocalDate, Weekday } from "./types";

const DAY_MS = 86_400_000;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const TIME_RE = /^(\d{2}):(\d{2})$/;

export function isLocalDate(value: unknown): value is LocalDate {
  if (typeof value !== "string") return false;
  const m = DATE_RE.exec(value);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d;
}

// 00:00..23:59, plus 24:00 when allowed (only as an end).
export function isClockTime(value: unknown, allow24 = false): value is ClockTime {
  if (typeof value !== "string") return false;
  const m = TIME_RE.exec(value);
  if (!m) return false;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h === 24 && mi === 0) return allow24;
  return h < 24 && mi < 60;
}

export function toMinutes(time: ClockTime): number {
  return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
}

export function fromMinutes(minutes: number): ClockTime {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function dateToUtcMs(date: LocalDate): number {
  return Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)));
}

function utcMsToDate(ms: number): LocalDate {
  return new Date(ms).toISOString().slice(0, 10);
}

export function addDays(date: LocalDate, days: number): LocalDate {
  return utcMsToDate(dateToUtcMs(date) + days * DAY_MS);
}

export function daysBetween(from: LocalDate, to: LocalDate): number {
  return Math.round((dateToUtcMs(to) - dateToUtcMs(from)) / DAY_MS);
}

export function isoWeekday(date: LocalDate): Weekday {
  const d = new Date(dateToUtcMs(date)).getUTCDay();
  return (d === 0 ? 7 : d) as Weekday;
}

// monday of the week holding date.
export function weekStart(date: LocalDate): LocalDate {
  return addDays(date, 1 - isoWeekday(date));
}

export function weekDates(date: LocalDate): LocalDate[] {
  const monday = weekStart(date);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

export function dateRange(from: LocalDate, to: LocalDate): LocalDate[] {
  const n = daysBetween(from, to);
  return Array.from({ length: Math.max(0, n + 1) }, (_, i) => addDays(from, i));
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(tz, f);
  }
  return f;
}

export function isTimeZone(tz: string): boolean {
  try {
    formatter(tz);
    return true;
  } catch {
    return false;
  }
}

export interface Wall {
  date: LocalDate;
  minutes: number; // minutes since local midnight, 0..1439
  time: ClockTime;
}

function wallParts(ms: number, tz: string) {
  const out: Record<string, number> = {};
  for (const p of formatter(tz).formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = Number(p.value);
  }
  return {
    y: out.year ?? 0,
    mo: out.month ?? 1,
    d: out.day ?? 1,
    h: (out.hour ?? 0) % 24,
    mi: out.minute ?? 0,
    s: out.second ?? 0,
  };
}

// the zone offset at an instant in ms (local = utc + offset).
export function offsetAt(ms: number, tz: string): number {
  const p = wallParts(ms, tz);
  const asUtc = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
  return asUtc - Math.floor(ms / 1000) * 1000;
}

export function instantToWall(ms: number, tz: string): Wall {
  const p = wallParts(ms, tz);
  const date = `${String(p.y).padStart(4, "0")}-${String(p.mo).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
  const minutes = p.h * 60 + p.mi;
  return { date, minutes, time: fromMinutes(minutes) };
}

// the instant of a wall-clock time. minutes may be 1440 (24:00, the next
// midnight). a time inside a dst gap maps to the end of the gap (the first
// instant after it), so the mapping never runs backwards; in a fold the first
// occurrence wins.
export function wallToInstant(date: LocalDate, minutes: number, tz: string): number {
  const wallUtc = dateToUtcMs(date) + minutes * 60_000;
  const before = offsetAt(wallUtc - DAY_MS, tz);
  const after = offsetAt(wallUtc + DAY_MS, tz);
  const hits = [before, after]
    .map((o) => wallUtc - o)
    .filter((t) => offsetAt(t, tz) === wallUtc - t)
    .sort((a, b) => a - b);
  if (hits[0] !== undefined) return hits[0];
  // gap: the transition lies between these instants; find it to the second
  let lo = Math.min(wallUtc - before, wallUtc - after);
  let hi = Math.max(wallUtc - before, wallUtc - after);
  const start = offsetAt(lo, tz);
  while (hi - lo > 1000) {
    const mid = lo + Math.floor((hi - lo) / 2000) * 1000;
    if (offsetAt(mid, tz) === start) lo = mid;
    else hi = mid;
  }
  return hi;
}

export function todayIn(tz: string, now: number): LocalDate {
  return instantToWall(now, tz).date;
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MONTH_NAMES = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// "Thu, Oct 15"
export function formatDate(date: LocalDate): string {
  const month = MONTH_NAMES[Number(date.slice(5, 7)) - 1];
  return `${DAY_NAMES[isoWeekday(date) - 1]}, ${month} ${Number(date.slice(8, 10))}`;
}
