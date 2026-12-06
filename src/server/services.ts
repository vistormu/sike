// domain services used by the cli. every write goes through applyOps, so it
// bumps rev exactly like a client sync and reaches phones on the next sync.
import type { Database } from "bun:sqlite";
import { buildWeek, type WeekView } from "../shared/occurrences";
import { newUserOps, type PutOp, type SyncOp } from "../shared/sync";
import { AREA_COLORS, type Area, type Placement, type Task, type TaskKind, type User } from "../shared/types";
import { getRow, liveData, selectRows } from "./db";
import { applyOps, BatchRejected } from "./sync";

export class ServiceError extends Error {}

const strip = <T extends { rev: number; deleted: boolean }>({ rev: _r, deleted: _d, ...rest }: T) => rest;

const newId = () => crypto.randomUUID();

// one command is one atomic batch: any rejected op rolls back all of it.
export function write(db: Database, ops: SyncOp[]): number {
  try {
    return applyOps(db, ops, { atomic: true }).rev;
  } catch (e) {
    if (e instanceof BatchRejected) throw new ServiceError(e.message);
    throw e;
  }
}

const put = <K extends PutOp["table"]>(table: K, id: string, fields: PutOp<K>["fields"]): PutOp =>
  ({ op: "put", table, id, fields }) as PutOp;

// users

export function listUsers(db: Database): User[] {
  return selectRows(db, "users", "deleted = 0").map(strip).sort((a, b) => a.name.localeCompare(b.name));
}

// finds a live user by id or by name (case-insensitive). with no ref and one
// user, that user.
export function findUser(db: Database, ref?: string): User {
  const users = listUsers(db);
  if (ref === undefined) {
    if (users.length === 1 && users[0]) return users[0];
    throw new ServiceError(users.length ? "more than one user: pass --user" : "no users yet: sike op user add");
  }
  const hit = users.find((u) => u.id === ref) ?? users.filter((u) => u.name.toLowerCase() === ref.toLowerCase())[0];
  if (!hit) throw new ServiceError(`no user ${ref}`);
  return hit;
}

// a new user starts with the seven default areas.
export function addUser(db: Database, fields: Partial<Omit<User, "id">> & { name: string }): User {
  const id = newId();
  write(db, newUserOps(id, fields, newId));
  return findUser(db, id);
}

export function editUser(db: Database, id: string, fields: Partial<Omit<User, "id">>): User {
  write(db, [put("users", id, fields)]);
  return findUser(db, id);
}

export function removeUser(db: Database, id: string) {
  write(db, [{ op: "del", table: "users", id }]);
}

// areas

export function listAreas(db: Database, userId: string): Area[] {
  return selectRows(db, "areas", "deleted = 0 AND user_id = ?", [userId])
    .map(strip)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
}

function liveRow<K extends "areas" | "tasks" | "placements">(db: Database, table: K, id: string) {
  const row = getRow(db, table, id);
  if (!row || row.deleted) throw new ServiceError(`no ${table.slice(0, -1)} ${id}`);
  return strip(row);
}

export const getArea = (db: Database, id: string) => liveRow(db, "areas", id) as Area;
export const getTask = (db: Database, id: string) => liveRow(db, "tasks", id) as Task;

// finds an area of a user by id or name (case-insensitive).
export function findArea(db: Database, userId: string, ref: string): Area {
  const areas = listAreas(db, userId);
  const hit = areas.find((a) => a.id === ref) ?? areas.find((a) => a.name.toLowerCase() === ref.toLowerCase());
  if (!hit) throw new ServiceError(`no area ${ref}`);
  return hit;
}

// new areas go last; colors cycle through the palette and may repeat.
export function addArea(db: Database, fields: Partial<Omit<Area, "id">> & { user_id: string; name: string }): Area {
  const areas = listAreas(db, fields.user_id);
  const id = newId();
  const position = Math.max(-1, ...areas.map((a) => a.position)) + 1;
  const color = AREA_COLORS[areas.length % AREA_COLORS.length];
  write(db, [put("areas", id, { color, position, ...fields })]);
  return getArea(db, id);
}

export function editArea(db: Database, id: string, fields: Partial<Omit<Area, "id">>): Area {
  getArea(db, id);
  write(db, [put("areas", id, fields)]);
  return getArea(db, id);
}

export function removeArea(db: Database, id: string) {
  write(db, [{ op: "del", table: "areas", id }]);
}

// tasks

export function listTasks(db: Database, userId: string, kind?: TaskKind): Task[] {
  const where = kind ? "deleted = 0 AND user_id = ? AND kind = ?" : "deleted = 0 AND user_id = ?";
  return selectRows(db, "tasks", where, kind ? [userId, kind] : [userId])
    .map(strip)
    .sort((a, b) => a.area_id.localeCompare(b.area_id) || a.position - b.position);
}

function group(db: Database, task: Pick<Task, "user_id" | "area_id" | "kind">): Task[] {
  return listTasks(db, task.user_id, task.kind).filter((t) => t.area_id === task.area_id);
}

export type NewPlacement = Omit<Placement, "id" | "task_id">;

// pending tasks go first in their area group (newest first); others go last.
export function addTask(
  db: Database,
  fields: Partial<Omit<Task, "id">> & Pick<Task, "user_id" | "area_id" | "name" | "kind">,
  placements: NewPlacement[] = [],
): Task {
  const positions = group(db, fields).map((t) => t.position);
  const position = fields.kind === "pending" ? Math.min(1, ...positions) - 1 : Math.max(-1, ...positions) + 1;
  const id = newId();
  const ops: SyncOp[] = [put("tasks", id, { position, ...fields })];
  for (const p of placements) ops.push(put("placements", newId(), { ...p, task_id: id }));
  write(db, ops);
  return getTask(db, id);
}

export function editTask(db: Database, id: string, fields: Partial<Omit<Task, "id">>): Task {
  getTask(db, id);
  write(db, [put("tasks", id, fields)]);
  return getTask(db, id);
}

export function removeTask(db: Database, id: string) {
  write(db, [{ op: "del", table: "tasks", id }]);
}

// moves a task to index (0-based) in its area group and renumbers the group.
export function reorderTask(db: Database, id: string, index: number): Task[] {
  const task = getTask(db, id);
  const rest = group(db, task).filter((t) => t.id !== id);
  const at = Math.max(0, Math.min(index, rest.length));
  const order = [...rest.slice(0, at), task, ...rest.slice(at)];
  const ops = order.flatMap((t, position) => (t.position === position ? [] : [put("tasks", t.id, { position })]));
  if (ops.length) write(db, ops);
  return group(db, task);
}

// placements

export function listPlacements(db: Database, taskId: string): Placement[] {
  return selectRows(db, "placements", "deleted = 0 AND task_id = ?", [taskId]).map(strip);
}

export function addPlacement(db: Database, taskId: string, fields: NewPlacement): Placement {
  const id = newId();
  write(db, [put("placements", id, { ...fields, task_id: taskId })]);
  return liveRow(db, "placements", id) as Placement;
}

export function removePlacement(db: Database, id: string) {
  write(db, [{ op: "del", table: "placements", id }]);
}

// week

export function week(db: Database, userId: string, date: string): { view: WeekView; tasks: Map<string, Task>; areas: Map<string, Area> } {
  const data = liveData(db);
  const tasks = data.tasks.filter((t) => t.user_id === userId);
  const ids = new Set(tasks.map((t) => t.id));
  const view = buildWeek({ tasks, placements: data.placements.filter((p) => ids.has(p.task_id)) }, date);
  return {
    view,
    tasks: new Map(tasks.map((t) => [t.id, t])),
    areas: new Map(data.areas.filter((a) => a.user_id === userId).map((a) => [a.id, a])),
  };
}
