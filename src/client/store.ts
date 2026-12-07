import { useSyncExternalStore } from "preact/compat";
import { liveRows, newUserOps, type SyncOp } from "../shared/sync";
import { AREA_COLORS, type Area, type Placement, type Result, type Row, type Table, type Task, type User } from "../shared/types";
import { validateArea, validatePlacement, validateTask, validateUser } from "../shared/validate";
import { SyncEngine } from "./sync";

export interface Toast {
  id: string;
  message: string;
  kind: "info" | "error";
  undo?: () => Promise<void>;
}

export type TaskDraft = Partial<Omit<Task, "user_id">> & Pick<Task, "area_id" | "kind" | "name">;
export type PlacementDraft = Partial<Omit<Placement, "task_id">> & Pick<Placement, "weekdays" | "start_time" | "end_time">;

const uuid = () => crypto.randomUUID();
const del = (table: Table, id: string): SyncOp => ({ op: "del", table, id });

function put<T extends { id: string }>(table: Table, { id, ...fields }: T): SyncOp {
  return { op: "put", table, id, fields };
}

function plain<T>(row: Row<T>): T {
  const { rev, deleted, ...value } = row;
  return value as T;
}

function required<T extends { id: string }>(rows: readonly T[], id: string | null, label: string): T {
  const row = rows.find(row => row.id === id);
  if (!row) throw new Error(`select a valid ${label}`);
  return row;
}

function checked<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

const byPosition = (a: { position: number; id: string }, b: { position: number; id: string }) =>
  a.position - b.position || a.id.localeCompare(b.id);

// rows cached before the reminders upgrade lack reminders and carry removed
// fields (notify, all_day, ...); read only the current shape so they never crash.
const task_ = (t: Task): Task => ({
  id: t.id, user_id: t.user_id, area_id: t.area_id, name: t.name, position: t.position, kind: t.kind,
  start_date: t.start_date, start_time: t.start_time, end_date: t.end_date, end_time: t.end_time,
  reminders: Array.isArray(t.reminders) ? t.reminders : [],
});
const placement_ = (p: Placement): Placement =>
  ({ id: p.id, task_id: p.task_id, weekdays: p.weekdays, start_time: p.start_time, end_time: p.end_time });

export function createStore(engine: SyncEngine) {
  const listeners = new Set<() => void>();
  let toasts: Toast[] = [];
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  function read() {
    const { records, activeUserId } = engine.state;
    const users = liveRows(records.users).map(row => plain<User>(row)).sort((a,b) => a.name.localeCompare(b.name));
    const active = users.find(user => user.id === activeUserId)?.id ?? null;
    const areas = liveRows(records.areas).filter(row => row.user_id === active).map(row => plain<Area>(row)).sort(byPosition);
    const tasks = liveRows(records.tasks).filter(row => row.user_id === active).map(row => task_(plain<Task>(row))).sort(byPosition);
    const ids = new Set(tasks.map(task => task.id));
    const placements = liveRows(records.placements).filter(row => ids.has(row.task_id)).map(row => placement_(plain<Placement>(row)));
    return { users, activeUserId: active, areas, tasks, placements, syncStatus: engine.status, toasts };
  }

  let state = read();
  function publish() {
    state = read();
    for (const listener of listeners) listener();
  }
  engine.subscribe(publish);

  function dismissToast(id: string) {
    if (toasts[0]?.id !== id) return;
    clearTimeout(toastTimer);
    toasts = [];
    publish();
  }

  function showToast(message: string, kind: Toast["kind"] = "info", undo?: () => Promise<void>) {
    const id = uuid();
    const toast: Toast = { id, message, kind };
    if (undo) toast.undo = async () => {
      if (!toasts.some(t => t.id === id)) return;
      dismissToast(id);
      await undo();
    };
    clearTimeout(toastTimer);
    toasts = [toast];
    publish();
    if (kind !== "error") toastTimer = setTimeout(() => dismissToast(id), undo ? 5000 : 3000);
    return id;
  }
  engine.onError = message => showToast(message, "error");

  // Form actions return null and publish an error toast on failure.
  function action<A extends unknown[], R>(fn: (...args: A) => Promise<R>) {
    return async (...args: A): Promise<R | null> => {
      try {
        return await fn(...args);
      } catch (error) {
        showToast(error instanceof Error ? error.message : String(error), "error");
        return null;
      }
    };
  }

  const user = () => required(state.users, state.activeUserId, "person");
  const area = (id: string) => required(state.areas, id, "area");
  const task = (id: string) => required(state.tasks, id, "task");
  const placementsFor = (id: string) => state.placements.filter(p => p.task_id === id);

  function placement(taskId: string, draft: PlacementDraft) {
    const old = draft.id ? required(placementsFor(taskId), draft.id, "placement") : undefined;
    return checked(validatePlacement({ ...old, ...draft, id: draft.id ?? uuid(), task_id: taskId }));
  }

  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    boot: () => engine.boot(),
    selectUser: action(async (id: string | null) => {
      if (id !== null) required(state.users, id, "person");
      await engine.selectUser(id);
    }),
    createUser: action(async (fields: Pick<User, "name"> & Partial<Pick<User, "emoji" | "ntfy_topic">>) => {
      const { id, ...profile } = checked(validateUser({ emoji: "🙂", ntfy_topic: "", ...fields, id: uuid() }));
      await engine.mutate(newUserOps(id, profile, uuid));
      await engine.selectUser(id);
      return id;
    }),
    updateUser: action(async (fields: Partial<Omit<User, "id">>) => {
      const profile = checked(validateUser({ ...user(), ...fields }));
      await engine.mutate([{ op: "put", table: "users", id: profile.id, fields }]);
    }),
    createArea: action(async (fields: Pick<Area, "name"> & Partial<Pick<Area, "color">>) => {
      const position = Math.max(-1, ...state.areas.map(a => a.position)) + 1;
      const color = AREA_COLORS[state.areas.length % AREA_COLORS.length];
      const row = checked(validateArea({ position, color, ...fields, id: uuid(), user_id: user().id }));
      await engine.mutate([put("areas", row)]);
      return row.id;
    }),
    updateArea: action(async (id: string, fields: Partial<Pick<Area, "name" | "color" | "position">>) => {
      checked(validateArea({ ...area(id), ...fields }));
      await engine.mutate([{ op: "put", table: "areas", id, fields }]);
    }),
    deleteArea: action(async (id: string) => {
      area(id);
      if (state.tasks.some(t => t.area_id === id)) throw new Error("the area still has tasks");
      await engine.mutate([del("areas", id)]);
    }),
    saveTask: action(async (draft: TaskDraft, placements?: PlacementDraft[]) => {
      area(draft.area_id);
      const old = draft.id ? task(draft.id) : undefined;
      const group = state.tasks.filter(t => t.area_id === draft.area_id && t.kind === draft.kind);
      const positions = group.map(t => t.position);
      const position = draft.kind === "pending" ? Math.min(1, ...positions) - 1 : Math.max(-1, ...positions) + 1;
      const dates = { start_date: null, start_time: null, end_date: null, end_time: null, reminders: [] };
      const row = checked(validateTask({ ...old, ...dates, ...(old?.kind === draft.kind ? old : {}),
        position: old?.kind === draft.kind && old.area_id === draft.area_id ? old.position : position,
        ...draft, id: draft.id ?? uuid(), user_id: user().id }));
      const previous = placementsFor(row.id);
      const next = placements?.map(p => placement(row.id, p)) ?? (row.kind === "weekly" ? previous : []);
      if (new Set(next.map(p => p.id)).size !== next.length) throw new Error("duplicate placement");
      if (row.kind === "weekly" && !next.length) throw new Error("a weekly task needs at least one placement");
      if (row.kind !== "weekly" && next.length) throw new Error("placements belong to weekly tasks only");
      const ops = [put("tasks", row), ...previous.filter(p => !next.some(n => p.id === n.id)).map(p => del("placements", p.id))];
      if (placements) ops.push(...next.map(p => put("placements", p)));
      await engine.mutate(ops);
      return row.id;
    }),
    deleteTask: action(async (id: string) => {
      const row = task(id);
      const placements = placementsFor(id);
      await engine.mutate([del("tasks", id), ...placements.map(p => del("placements", p.id))]);
      showToast("task deleted", "info", async () => {
        if (state.activeUserId !== row.user_id) return;
        try {
          area(row.area_id);
          await engine.mutate([put("tasks", row), ...placements.map(p => put("placements", p))]);
        } catch (error) {
          showToast(error instanceof Error ? error.message : String(error), "error");
        }
      });
    }),
    placeTask: action(async (id: string, draft: PlacementDraft) => {
      if (task(id).kind !== "weekly") throw new Error("placements belong to weekly tasks only");
      const row = placement(id, draft);
      await engine.mutate([put("placements", row)]);
      return row.id;
    }),
    unplaceTask: action(async (id: string) => {
      const row = required(state.placements, id, "placement");
      if (placementsFor(row.task_id).length === 1) throw new Error("a weekly task needs at least one placement");
      await engine.mutate([del("placements", id)]);
    }),
    reorderPending: action(async (id: string, index: number) => {
      const row = task(id);
      if (row.kind !== "pending" || !Number.isInteger(index)) throw new Error("invalid pending task move");
      const group = state.tasks.filter(t => t.kind === "pending" && t.area_id === row.area_id && t.id !== id);
      group.splice(Math.max(0, index), 0, row);
      const ops: SyncOp[] = group.flatMap((t, position) => t.position === position ? [] :
        [{ op: "put", table: "tasks", id: t.id, fields: { position } }]);
      if (ops.length) await engine.mutate(ops);
    }),
    sendTestNotification: action(async (userId: string = user().id) => {
      required(state.users, userId, "person");
      await engine.sendTestNotification(userId);
      showToast("test notification sent");
    }),
    showToast,
    dismissToast,
  };
}

export const store = createStore(new SyncEngine());
export function useStore(source = store) {
  return useSyncExternalStore(source.subscribe, source.getSnapshot);
}
