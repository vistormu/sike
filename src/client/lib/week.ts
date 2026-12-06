// week grid geometry: where a timed block sits, how tall it is, and whether
// its hour range shows. pure, so issue 0003, 0004 and 0008 are unit tested.
import { layoutDay } from "../../shared/layout";
import type { HourRange } from "../../shared/occurrences";
import { toMinutes } from "../../shared/time";
import type { ClockTime } from "../../shared/types";

export const HOUR_PX = 56; // 30 minutes = 28px, the minimum block
export const MIN_BLOCK_PX = 28;
export const HOURS_BELOW_PX = 46; // desktop: room for the hour range under the title
export const PHONE_COLUMN_PX = 150; // phone: narrowest column that fits a title and inline hours

export type Layout = "desktop" | "phone";

export function gridHeight(hours: HourRange): number {
  return (hours.end - hours.start) * HOUR_PX;
}

export function hourMarks(hours: HourRange): number[] {
  return Array.from({ length: hours.end - hours.start }, (_, i) => hours.start + i);
}

export function minutesTop(minutes: number, hours: HourRange): number {
  return ((minutes - hours.start * 60) / 60) * HOUR_PX;
}

// a block never shrinks under 28px and never pokes out of the grid's bottom
// (a short task ending at 24:00 grows upwards instead).
export function blockBox(start: ClockTime, end: ClockTime | null, hours: HourRange): { top: number; height: number } {
  const s = toMinutes(start);
  const e = end === null ? s : toMinutes(end);
  const height = Math.max(MIN_BLOCK_PX, ((e - s) / 60) * HOUR_PX);
  const top = Math.max(0, Math.min(minutesTop(s, hours), gridHeight(hours) - height));
  return { top, height };
}

// phone: always inline at the end of the title line. desktop: under the
// title when there is room, otherwise left out.
export function hoursPlacement(height: number, layout: Layout): "inline" | "below" | "none" {
  if (layout === "phone") return "inline";
  return height >= HOURS_BELOW_PX ? "below" : "none";
}

// the now-line offset, or null when now is outside the visible hours.
export function nowTop(minutes: number, hours: HourRange): number | null {
  if (minutes < hours.start * 60 || minutes > hours.end * 60) return null;
  return minutesTop(minutes, hours);
}

export interface BlockBox {
  key: string;
  top: number;
  height: number;
  column: number;
  columns: number;
}

// overlap columns from the drawn boxes (after the 28px minimum and the
// clamp at 24:00), so blocks that only touch on screen never cover each other.
export function layoutBlocks(
  blocks: readonly { key: string; start_time: ClockTime | null; end_time: ClockTime | null }[],
  hours: HourRange,
): BlockBox[] {
  const boxes = new Map(blocks.filter(b => b.start_time !== null).map(b => [b.key, blockBox(b.start_time!, b.end_time, hours)]));
  const placed = layoutDay(
    [...boxes].map(([id, box]) => ({ id, start: box.top, end: box.top + box.height })),
    0,
  );
  return placed.map(p => ({ key: p.id, ...boxes.get(p.id)!, column: p.column, columns: p.columns }));
}

// the most columns any cluster of the day needs.
export function maxColumns(boxes: readonly BlockBox[]): number {
  return boxes.reduce((n, b) => Math.max(n, b.columns), 1);
}
