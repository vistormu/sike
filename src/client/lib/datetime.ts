// typed date and time input: 24h times, day-first dates, and the short date
// label. no dom, so the pickers and tests share it.
import { addDays, daysBetween, formatDate, fromMinutes, isClockTime, isLocalDate, isoWeekday } from "../../shared/time";
import type { ClockTime, LocalDate } from "../../shared/types";

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const WEEKDAY_PREFIX = /^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,?\s*/;

// "18:30", "1830", "930", "9", "9.30", "18h30". 24:00 only when allowEnd.
export function parseTime(text: string, allowEnd = false): ClockTime | null {
  const s = text.trim().toLowerCase().replace(/[.h]/, ":");
  let h: number;
  let m: number;
  const colon = /^(\d{1,2})(?::(\d{2}))?$/.exec(s);
  const digits = /^(\d{3,4})$/.exec(s);
  if (colon) {
    h = Number(colon[1]);
    m = Number(colon[2] ?? 0);
  } else if (digits) {
    const d = digits[1]!.padStart(4, "0");
    h = Number(d.slice(0, 2));
    m = Number(d.slice(2));
  } else return null;
  if (m > 59 || h > 24) return null;
  const time = fromMinutes(h * 60 + m);
  return isClockTime(time, allowEnd) ? time : null;
}

function month(word: string): number | null {
  const i = MONTHS.indexOf(word.slice(0, 3));
  return i === -1 || word.length < 3 ? null : i + 1;
}

function build(y: number, mo: number, d: number): LocalDate | null {
  const date = `${String(y).padStart(4, "0")}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  return isLocalDate(date) ? date : null;
}

// without a year, the date nearest to today wins (ties go forward).
function nearest(today: LocalDate, mo: number, d: number): LocalDate | null {
  const y = Number(today.slice(0, 4));
  let best: LocalDate | null = null;
  for (const year of [y - 1, y, y + 1]) {
    const date = build(year, mo, d);
    if (!date) continue;
    if (!best || Math.abs(daysBetween(today, date)) <= Math.abs(daysBetween(today, best))) best = date;
  }
  return best;
}

function withYear(today: LocalDate, mo: number, d: number, year?: string): LocalDate | null {
  if (year === undefined) return nearest(today, mo, d);
  const y = year.length === 2 ? 2000 + Number(year) : Number(year);
  return build(y, mo, d);
}

// "15/10", "15/10/2027", "15.10.27", "Oct 15", "15 oct", "Thu, Oct 15, 2027",
// "2027-10-15", "today", "tomorrow".
export function parseDate(text: string, today: LocalDate): LocalDate | null {
  const s = text.trim().toLowerCase().replace(WEEKDAY_PREFIX, "");
  if (s === "today") return today;
  if (s === "tomorrow") return addDays(today, 1);
  if (isLocalDate(s)) return s;
  let m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/.exec(s);
  if (m) return withYear(today, Number(m[2]), Number(m[1]), m[3]);
  m = /^([a-z]+)\.?\s+(\d{1,2})(?:,?\s+(\d{4}))?$/.exec(s);
  if (m) {
    const mo = month(m[1]!);
    return mo ? withYear(today, mo, Number(m[2]), m[3]) : null;
  }
  m = /^(\d{1,2})\s+([a-z]+)\.?(?:,?\s+(\d{4}))?$/.exec(s);
  if (m) {
    const mo = month(m[2]!);
    return mo ? withYear(today, mo, Number(m[1]), m[3]) : null;
  }
  return null;
}

// "Thu, Oct 15" ("Oct 15" when compact), plus the year when the date is more than ~6 months away.
export function showDate(date: LocalDate, today: LocalDate, compact = false): string {
  const far = Math.abs(daysBetween(today, date)) > 182;
  const text = compact ? formatDate(date).replace(/^[A-Za-z]+, /, "") : formatDate(date);
  return far ? `${text}, ${date.slice(0, 4)}` : text;
}

// the 42 days (6 monday-first weeks) of a month grid.
export function monthGrid(month: LocalDate): LocalDate[] {
  const first = `${month.slice(0, 7)}-01`;
  const day = new Date(`${first}T00:00:00Z`).getUTCDay();
  const start = addDays(first, -((day + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => addDays(start, i));
}

export function shiftMonth(month: LocalDate, by: number): LocalDate {
  const y = Number(month.slice(0, 4));
  const mo = Number(month.slice(5, 7)) - 1 + by;
  const year = y + Math.floor(mo / 12);
  return `${year}-${String(((mo % 12) + 12) % 12 + 1).padStart(2, "0")}-01`;
}

export function monthLabel(month: LocalDate): string {
  const name = MONTHS[Number(month.slice(5, 7)) - 1]!;
  return `${name[0]!.toUpperCase()}${name.slice(1)} ${month.slice(0, 4)}`;
}

const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// the monday-to-sunday week holding date, as "Oct 12 – 18 · week 42" (iso week).
export function weekLabel(date: LocalDate): string {
  const monday = addDays(date, 1 - isoWeekday(date));
  const sunday = addDays(monday, 6);
  const thursday = addDays(monday, 3);
  const week = Math.floor(daysBetween(`${thursday.slice(0, 4)}-01-01`, thursday) / 7) + 1;
  const m = (d: LocalDate) => MONTH_SHORT[Number(d.slice(5, 7)) - 1]!;
  const end = m(monday) === m(sunday) ? String(Number(sunday.slice(8))) : `${m(sunday)} ${Number(sunday.slice(8))}`;
  return `${m(monday)} ${Number(monday.slice(8))} – ${end} · week ${week}`;
}
