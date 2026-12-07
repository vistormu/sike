import { useEffect, useRef, useState } from "preact/hooks";
import { isoWeekday } from "../../shared/time";
import { type LocalDate, type Reminder, type Task, type TaskKind, type Weekday, WARN_UNITS, type WarnUnit } from "../../shared/types";
import { AreaOption } from "../components/AreaOption";
import { Button } from "../components/Button";
import { DatePicker } from "../components/DatePicker";
import { Field, TextInput } from "../components/Field";
import { Segment } from "../components/Segment";
import { TimePicker } from "../components/TimePicker";
import { parseDate, parseTime } from "../lib/datetime";
import { dateText, type DatedText, type PlacementText, readDated, readPlacements, readReminders, type ReminderText } from "../lib/form";
import { cx, WEEKDAY_LETTERS } from "../lib/ui";
import { store, type PlacementDraft, type TaskDraft } from "../store";
import type { Snapshot } from "./types";

const WHEN: { value: TaskKind; label: string }[] = [
  { value: "weekly", label: "Every week" },
  { value: "date", label: "On a date" },
  { value: "pending", label: "Pending" },
  { value: "someday", label: "Someday" },
];
const UNITS: { value: WarnUnit; label: string }[] = WARN_UNITS.map(u => ({ value: u, label: u.slice(0, u === "minutes" ? 3 : 1) }));
const DAYS = WEEKDAY_LETTERS.map((label, i) => ({ value: (i + 1) as Weekday, label }));

const newPlacement = (day: LocalDate): PlacementText =>
  ({ key: crypto.randomUUID(), weekdays: [isoWeekday(day)], start: "09:00", end: "10:00" });
const newReminder = (): ReminderText => ({ key: crypto.randomUUID(), amount: "0", unit: "minutes", enabled: true });
const reminderText = (r: Reminder): ReminderText => ({ key: crypto.randomUUID(), amount: String(r.amount), unit: r.unit, enabled: r.enabled });

const SECTION = "text-label uppercase text-text-muted";

function Eye({ off }: { off: boolean }) {
  return (
    <svg class="pointer-events-none" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
      <path d="M1 8s2.5-5 7-5 7 5 7 5-2.5 5-7 5-7-5-7-5z" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
      {off && <path d="M2 14L14 2" />}
    </svg>
  );
}

// create or edit a task. its when decides its tab (decisions/0005).
export function TaskForm({ state, today, day, kind, task, close }: {
  state: Snapshot; today: LocalDate; day: LocalDate; kind: TaskKind; task: Task | null; close: () => void;
}) {
  const [name, setName] = useState(task?.name ?? "");
  const [areaId, setAreaId] = useState(task?.area_id ?? state.areas[0]?.id ?? "");
  const [when, setWhen] = useState<TaskKind>(task?.kind ?? kind);
  const [placements, setPlacements] = useState<PlacementText[]>(() => {
    const own = task ? state.placements.filter(p => p.task_id === task.id) : [];
    if (!own.length) return [newPlacement(day)];
    return own.map(p => ({ key: p.id, id: p.id, weekdays: p.weekdays, start: p.start_time, end: p.end_time }));
  });
  const [dated, setDated] = useState<DatedText>(() => ({
    start_date: dateText(task?.kind === "date" ? task.start_date : day, today, true),
    start_time: task?.start_time ?? "",
    end_date: dateText(task?.end_date ?? null, today, true),
    end_time: task?.end_time ?? "",
  }));
  const [reminders, setReminders] = useState<ReminderText[]>(() => (task?.reminders ?? []).map(reminderText));
  const [busy, setBusy] = useState(false);
  // focus moves into the form when it opens (first field: the name).
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => formRef.current?.querySelector<HTMLInputElement>("input")?.focus(), []);
  const date = (fields: Partial<DatedText>) => setDated(d => ({ ...d, ...fields }));
  const placementAt = (key: string, fields: Partial<PlacementText>) =>
    setPlacements(rows => rows.map(p => (p.key === key ? { ...p, ...fields } : p)));
  const reminderAt = (key: string, fields: Partial<ReminderText>) =>
    setReminders(rows => rows.map(r => (r.key === key ? { ...r, ...fields } : r)));

  async function save(e: Event) {
    e.preventDefault();
    if (busy) return;
    // pending and someday tasks carry no reminders.
    const draft: TaskDraft = { name: name.trim(), area_id: areaId, kind: when, reminders: [] };
    if (task) draft.id = task.id;
    let rows: PlacementDraft[] | undefined;
    if (when === "date" || when === "weekly") {
      const read = readReminders(reminders);
      if (!read.ok) return void store.showToast(read.error, "error");
      draft.reminders = read.value;
    }
    if (when === "date") {
      const read = readDated(dated, today);
      if (!read.ok) return void store.showToast(read.error, "error");
      Object.assign(draft, read.value);
    }
    if (when === "weekly") {
      const read = readPlacements(placements);
      if (!read.ok) return void store.showToast(read.error, "error");
      rows = read.value;
    }
    setBusy(true);
    const id = await store.saveTask(draft, rows);
    setBusy(false);
    if (id) close();
  }

  async function remove() {
    if (!task) return;
    close();
    await store.deleteTask(task.id);
  }

  const dash = <span class="text-text-muted" aria-hidden="true">–</span>;
  const save_ = <Button type="submit" variant="primary" disabled={busy}>Save</Button>;
  return (
    <form ref={formRef} onSubmit={save} class="flex min-h-full flex-col">
      <div class="hidden items-center gap-2 px-6 pt-6 md:flex">
        <h2 class="min-w-0 flex-1 truncate text-display">Task</h2>
        <Button square aria-label="close" onClick={close}>×</Button>
      </div>
      <div class="grid min-h-[78px] grid-cols-[36px_1fr_auto] items-center gap-2 border-b-2 border-border px-4 pt-6 pb-4 md:hidden">
        <Button square aria-label="close" onClick={close}>&lt;</Button>
        <h2 class="text-center text-title">Task</h2>
        {save_}
      </div>

      <div class="flex flex-col gap-5 px-4 pt-4 md:px-6 md:pt-6">
      <Field label="Name">
        <TextInput value={name} onInput={e => setName(e.currentTarget.value)} maxLength={200} />
      </Field>

      <div class="flex flex-col gap-2">
        <span class={SECTION}>Area</span>
        <div class="grid grid-cols-4 md:grid-cols-3">
          {state.areas.map(a => <AreaOption key={a.id} area={a} selected={a.id === areaId} onPick={() => setAreaId(a.id)} />)}
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <span class={SECTION}>When</span>
        <Segment label="When" options={WHEN} isOn={v => v === when} onPick={setWhen} />
      </div>

      {when === "weekly" && (
        <div class="flex flex-col gap-2">
          <span class={SECTION}>Weekly schedule</span>
          {placements.map(p => (
            <div key={p.key} class="flex flex-col gap-2">
              <Segment label="Days" options={DAYS} isOn={d => p.weekdays.includes(d)}
                onPick={d => {
                  const on = p.weekdays.includes(d);
                  if (on && p.weekdays.length === 1) return;
                  placementAt(p.key, { weekdays: (on ? p.weekdays.filter(x => x !== d) : [...p.weekdays, d]).sort((a, b) => a - b) });
                }} />
              <div class="flex items-center gap-2">
                <TimePicker label="Start" text={p.start} onText={v => placementAt(p.key, { start: v })} />
                {dash}
                <TimePicker label="End" end reference={parseTime(p.start)} text={p.end} onText={v => placementAt(p.key, { end: v })} />
                {placements.length > 1 && (
                  <Button square aria-label="remove time" onClick={() => setPlacements(rows => rows.filter(x => x.key !== p.key))}>×</Button>
                )}
              </div>
            </div>
          ))}
          <Button square class="self-start" aria-label="add time" onClick={() => setPlacements(rows => [...rows, newPlacement(day)])}>+</Button>
        </div>
      )}

      {when === "date" && (
        <div class="flex flex-col gap-2">
          <span class={SECTION}>Date</span>
          <div class="flex items-center gap-2">
            <DatePicker compact label="Start" today={today} text={dated.start_date} onText={v => date({ start_date: v })} />
            <div class="flex w-[76px] shrink-0"><TimePicker label="Start time" text={dated.start_time} onText={v => date({ start_time: v })} /></div>
            {dash}
            <DatePicker compact label="End" today={today} reference={parseDate(dated.start_date, today)} text={dated.end_date}
              onText={v => date({ end_date: v })} />
            <div class="flex w-[76px] shrink-0">
              <TimePicker label="End time" end reference={parseTime(dated.start_time)} text={dated.end_time} onText={v => date({ end_time: v })} />
            </div>
          </div>
        </div>
      )}

      {(when === "weekly" || when === "date") && (
        <div class="flex flex-col gap-2">
          <span class={SECTION}>Notify</span>
          {reminders.map(r => (
            <div key={r.key} class="flex items-center gap-2">
              <div class="w-9 shrink-0">
                <TextInput small aria-label="Notify amount" inputMode="numeric" value={r.amount} onInput={e => reminderAt(r.key, { amount: e.currentTarget.value })}
                  class={cx("px-0! text-center", !r.enabled && "opacity-40")} />
              </div>
              <Segment label="Notify unit" class={cx("flex-1", !r.enabled && "opacity-40")} options={UNITS}
                isOn={u => u === r.unit} onPick={u => reminderAt(r.key, { unit: u })} />
              <Button square aria-label={r.enabled ? "mute reminder" : "unmute reminder"} aria-pressed={!r.enabled}
                onClick={() => reminderAt(r.key, { enabled: !r.enabled })}><Eye off={!r.enabled} /></Button>
              <Button square aria-label="remove reminder" onClick={() => setReminders(rows => rows.filter(x => x.key !== r.key))}>×</Button>
            </div>
          ))}
          <Button square class="self-start" aria-label="add reminder" onClick={() => setReminders(rows => [...rows, newReminder()])}>+</Button>
        </div>
      )}

      </div>

      <div class="mt-auto flex items-center justify-center gap-2 px-4 py-6 md:justify-between md:px-6">
        {task ? <Button class="text-danger" onClick={remove}>Delete task</Button> : <span />}
        <span class="hidden md:block">{save_}</span>
      </div>
    </form>
  );
}
