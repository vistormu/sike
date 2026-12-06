// the task form keeps what was typed; save reads it here. a field that does
// not parse blocks save with one short error instead of reverting.
import type { LocalDate, Result, Weekday, WarnUnit } from "../../shared/types";
import { parseDate, parseTime, showDate } from "./datetime";

export interface PlacementText {
  key: string;
  id?: string;
  weekdays: Weekday[];
  start: string;
  end: string;
  notify_start: boolean;
  notify_end: boolean;
}

export interface DatedText {
  start_date: string;
  start_time: string;
  end_date: string;
  end_time: string;
  all_day: boolean;
  notify: boolean;
  warn: string;
  warn_unit: WarnUnit;
}

export interface PlacementValue {
  id?: string;
  weekdays: Weekday[];
  start_time: string;
  end_time: string;
  notify_start: boolean;
  notify_end: boolean;
}

export interface DatedValue {
  start_date: LocalDate | null;
  start_time: string | null;
  end_date: LocalDate | null;
  end_time: string | null;
  all_day: boolean;
  notify: boolean;
  warn_amount: number | null;
  warn_unit: WarnUnit | null;
}

const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export function readPlacements(rows: readonly PlacementText[]): Result<PlacementValue[]> {
  const out: PlacementValue[] = [];
  for (const row of rows) {
    if (row.start.trim() === "" || row.end.trim() === "") return fail("every time needs a from and a to");
    const start = parseTime(row.start);
    if (!start) return fail(`from ${row.start.trim()} is not a time`);
    const end = parseTime(row.end, true);
    if (!end) return fail(`to ${row.end.trim()} is not a time`);
    const { key, start: _s, end: _e, ...rest } = row;
    out.push({ ...rest, start_time: start, end_time: end });
  }
  return { ok: true, value: out };
}

function optional<T>(text: string, parse: (t: string) => T | null, what: string): Result<T | null> {
  if (text.trim() === "") return { ok: true, value: null };
  const value = parse(text);
  return value === null ? fail(`${what} ${text.trim()} is not ${what.endsWith("date") ? "a date" : "a time"}`) : { ok: true, value };
}

export function readDated(d: DatedText, today: LocalDate): Result<DatedValue> {
  const startDate = optional(d.start_date, t => parseDate(t, today), "start date");
  if (!startDate.ok) return startDate;
  const endDate = optional(d.end_date, t => parseDate(t, today), "end date");
  if (!endDate.ok) return endDate;
  const startTime = d.all_day ? { ok: true as const, value: null } : optional(d.start_time, t => parseTime(t), "start time");
  if (!startTime.ok) return startTime;
  const endTime = d.all_day ? { ok: true as const, value: null } : optional(d.end_time, t => parseTime(t, true), "end time");
  if (!endTime.ok) return endTime;
  const warn = d.warn.trim() === "" ? null : Number(d.warn);
  if (warn !== null && !(Number.isInteger(warn) && warn > 0)) return fail("warn before must be a whole number");
  if (startTime.value && !startDate.value) return fail("a start time needs a start date");
  // an end time alone on the start day needs no repeated end date.
  const end_date = endDate.value ?? (endTime.value ? startDate.value : null);
  if (endTime.value && !end_date) return fail("an end time needs a date");
  return {
    ok: true,
    value: {
      start_date: startDate.value,
      start_time: startDate.value ? startTime.value : null,
      end_date,
      end_time: end_date ? endTime.value : null,
      all_day: d.all_day,
      notify: d.notify,
      warn_amount: warn,
      warn_unit: warn === null ? null : d.warn_unit,
    },
  };
}

export const dateText = (date: LocalDate | null, today: LocalDate) => (date ? showDate(date, today) : "");
