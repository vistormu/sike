// domain types and constants shared by client, server and cli.
// no bun, node or dom dependencies.

export type LocalDate = string; // YYYY-MM-DD, wall-clock date in SIKE_TZ
export type ClockTime = string; // HH:MM, 00:00..24:00 (24:00 only as an end)
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // iso, monday = 1

export const AREA_COLORS = [
  "lavender",
  "sky",
  "apricot",
  "coral",
  "mint",
  "lime",
  "pink",
  "sand",
  "aqua",
  "periwinkle",
  "peach",
  "sage",
] as const;
export type AreaColor = (typeof AREA_COLORS)[number];

export const DEFAULT_AREAS: readonly { name: string; color: AreaColor }[] = [
  { name: "Self", color: "lavender" },
  { name: "Work", color: "sky" },
  { name: "Body", color: "apricot" },
  { name: "Admin", color: "coral" },
  { name: "Home", color: "mint" },
  { name: "Social", color: "lime" },
  { name: "Fun", color: "pink" },
];

export const TASK_KINDS = ["weekly", "date", "pending", "someday"] as const;
export type TaskKind = (typeof TASK_KINDS)[number];

export const WARN_UNITS = ["minutes", "hours", "days", "weeks"] as const;
export type WarnUnit = (typeof WARN_UNITS)[number];

export const DEFAULT_TZ = "Europe/Madrid";

export interface User {
  id: string;
  name: string;
  emoji: string;
  ntfy_topic: string;
}

export interface Area {
  id: string;
  user_id: string;
  name: string;
  color: AreaColor;
  position: number;
}

export interface Task {
  id: string;
  user_id: string;
  area_id: string;
  name: string;
  position: number;
  kind: TaskKind;
  // kind = date only; null otherwise.
  start_date: LocalDate | null;
  start_time: ClockTime | null;
  end_date: LocalDate | null;
  end_time: ClockTime | null;
  all_day: boolean;
  notify: boolean;
  warn_amount: number | null;
  warn_unit: WarnUnit | null;
}

export interface Placement {
  id: string;
  task_id: string;
  weekdays: Weekday[];
  start_time: ClockTime;
  end_time: ClockTime;
  notify_start: boolean;
  notify_end: boolean;
}

export interface Records {
  users: User;
  areas: Area;
  tasks: Task;
  placements: Placement;
}
export type Table = keyof Records;
export const TABLES: readonly Table[] = ["users", "areas", "tasks", "placements"];

// a synced row: the record plus its server revision and tombstone flag.
export type Row<T> = T & { rev: number; deleted: boolean };

export type Result<T> = { ok: true; value: T } | { ok: false; error: string };
