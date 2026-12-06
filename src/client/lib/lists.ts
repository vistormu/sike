// list shaping for pending, someday and upcoming. pure and dom free.
import { datedShape } from "../../shared/validate";
import { addDays, daysBetween, isoWeekday, toMinutes } from "../../shared/time";
import type { Area, LocalDate, Task } from "../../shared/types";

export interface AreaGroup {
  area: Area;
  tasks: Task[];
}

// one group per area (in area order) holding its tasks of a kind, by position.
export function groupByArea(areas: readonly Area[], tasks: readonly Task[], kind: Task["kind"]): AreaGroup[] {
  return areas
    .map(area => ({
      area,
      tasks: tasks.filter(t => t.kind === kind && t.area_id === area.id)
        .sort((a, b) => a.position - b.position || a.id.localeCompare(b.id)),
    }))
    .filter(g => g.tasks.length > 0);
}

// where a dragged row lands among its siblings (the dragged row left out):
// the number of sibling midpoints above the pointer.
export function dropIndex(midpoints: readonly number[], y: number): number {
  return midpoints.filter(m => m < y).length;
}

// the order a group shows while a row is dragged to index.
export function previewOrder<T extends { id: string }>(items: readonly T[], id: string, index: number): T[] {
  const moving = items.find(t => t.id === id);
  if (!moving) return [...items];
  const rest = items.filter(t => t.id !== id);
  rest.splice(Math.max(0, Math.min(index, rest.length)), 0, moving);
  return rest;
}

export interface UpcomingItem {
  task: Task;
  date: LocalDate; // the day it sorts and groups by
  time: string | null;
  past: boolean;
  near: boolean;
}

export const NEAR_DAYS = 2;

export function upcomingItems(tasks: readonly Task[], today: LocalDate): UpcomingItem[] {
  const out: UpcomingItem[] = [];
  for (const task of tasks) {
    const s = datedShape(task);
    if (!s) continue;
    if (s.shape === "stretch") {
      const past = s.to < today;
      out.push({ task, date: past || s.from >= today ? s.from : today, time: null, past, near: false });
      continue;
    }
    const time = s.shape === "deadline" ? s.time : s.start;
    const past = s.date < today;
    const near = s.shape === "deadline" && !past && daysBetween(today, s.date) <= NEAR_DAYS;
    out.push({ task, date: s.date, time, past, near });
  }
  const minutes = (i: UpcomingItem) => (i.time === null ? -1 : toMinutes(i.time));
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : minutes(a) - minutes(b) || a.task.name.localeCompare(b.task.name)));
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

// Today, Tomorrow, This week, Next week, then month names (with the year when not this year).
export function periodOf(date: LocalDate, today: LocalDate): string {
  const d = daysBetween(today, date);
  if (d <= 0) return "Today";
  if (d === 1) return "Tomorrow";
  const monday = addDays(today, 1 - isoWeekday(today));
  const w = Math.floor(daysBetween(monday, date) / 7);
  if (w === 0) return "This week";
  if (w === 1) return "Next week";
  const name = MONTH_NAMES[Number(date.slice(5, 7)) - 1]!;
  return date.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${date.slice(0, 4)}`;
}

export function groupUpcoming(items: readonly UpcomingItem[], today: LocalDate) {
  const past = items.filter(i => i.past).reverse();
  const groups: { label: string; items: UpcomingItem[] }[] = [];
  for (const item of items) {
    if (item.past) continue;
    const label = periodOf(item.date, today);
    const last = groups.at(-1);
    if (last?.label === label) last.items.push(item);
    else groups.push({ label, items: [item] });
  }
  return { past, groups };
}

// a drag only lands when released inside its own area card.
export function insideBox(box: { left: number; top: number; right: number; bottom: number }, x: number, y: number): boolean {
  return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
}

// Alt+ArrowUp / Alt+ArrowDown on a pending row: the target index among its
// siblings (the row left out), or null at either end.
export function keyMoveIndex(index: number, length: number, key: string): number | null {
  if (key === "ArrowUp") return index > 0 ? index - 1 : null;
  if (key === "ArrowDown") return index < length - 1 ? index + 1 : null;
  return null;
}
