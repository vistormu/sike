import { useEffect, useRef, useState } from "preact/hooks";
import { isoWeekday } from "../../shared/time";
import { type LocalDate, type Task, type TaskKind, type Weekday, WARN_UNITS, type WarnUnit } from "../../shared/types";
import { AreaOption } from "../components/AreaOption";
import { Button } from "../components/Button";
import { Check } from "../components/Check";
import { DatePicker } from "../components/DatePicker";
import { Field, TextInput } from "../components/Field";
import { Segment } from "../components/Segment";
import { TimePicker } from "../components/TimePicker";
import { dateText, type DatedText, type PlacementText, readDated, readPlacements } from "../lib/form";
import { WEEKDAY_LETTERS } from "../lib/ui";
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
  ({ key: crypto.randomUUID(), weekdays: [isoWeekday(day)], start: "09:00", end: "10:00", notify_start: false, notify_end: false });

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
    return own.map(p => ({ key: p.id, id: p.id, weekdays: p.weekdays, start: p.start_time, end: p.end_time,
      notify_start: p.notify_start, notify_end: p.notify_end }));
  });
  const [dated, setDated] = useState<DatedText>(() => ({
    start_date: dateText(task?.kind === "date" ? task.start_date : day, today),
    start_time: task?.start_time ?? "",
    end_date: dateText(task?.end_date ?? null, today),
    end_time: task?.end_time ?? "",
    all_day: task?.all_day ?? false,
    notify: task?.notify ?? false,
    warn: task?.warn_amount ? String(task.warn_amount) : "",
    warn_unit: task?.warn_unit ?? "days",
  }));
  const [busy, setBusy] = useState(false);
  // focus moves into the form when it opens (first field: the name).
  const formRef = useRef<HTMLFormElement>(null);
  useEffect(() => formRef.current?.querySelector<HTMLInputElement>("input")?.focus(), []);
  const date = (fields: Partial<DatedText>) => setDated(d => ({ ...d, ...fields }));
  const placementAt = (key: string, fields: Partial<PlacementText>) =>
    setPlacements(rows => rows.map(p => (p.key === key ? { ...p, ...fields } : p)));

  async function save(e: Event) {
    e.preventDefault();
    if (busy) return;
    const draft: TaskDraft = { name: name.trim(), area_id: areaId, kind: when };
    if (task) draft.id = task.id;
    let rows: PlacementDraft[] | undefined;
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

      <div class="flex flex-col gap-6 px-4 pt-4 md:px-6 md:pt-6">
      <Field label="Name">
        <TextInput value={name} onInput={e => setName(e.currentTarget.value)} maxLength={200} />
      </Field>

      <div class="flex flex-col gap-2">
        <span class="text-label uppercase text-text-muted">Area</span>
        <div class="grid grid-cols-2 gap-x-4">
          {state.areas.map(a => <AreaOption key={a.id} area={a} selected={a.id === areaId} onPick={() => setAreaId(a.id)} />)}
        </div>
      </div>

      <div class="flex flex-col gap-2">
        <span class="text-label uppercase text-text-muted">When</span>
        <Segment label="When" class="[&_button]:h-9" options={WHEN} isOn={v => v === when} onPick={setWhen} />
      </div>

      {when === "weekly" && (
        <div class="flex flex-col gap-2">
          <span class="text-label uppercase text-text-muted">Weekly schedule</span>
          {placements.map(p => (
            <div key={p.key} class="flex flex-col gap-2 border-2 border-border bg-surface p-3">
              <div class="flex gap-2">
                <Segment label="Days" class="flex-1 [&_button]:h-9" options={DAYS} isOn={d => p.weekdays.includes(d)}
                  onPick={d => {
                    const on = p.weekdays.includes(d);
                    if (on && p.weekdays.length === 1) return;
                    placementAt(p.key, { weekdays: (on ? p.weekdays.filter(x => x !== d) : [...p.weekdays, d]).sort((a, b) => a - b) });
                  }} />
                {placements.length > 1 && (
                  <Button square aria-label="remove time" onClick={() => setPlacements(rows => rows.filter(x => x.key !== p.key))}>✕</Button>
                )}
              </div>
              <div class="grid grid-cols-2 gap-2">
                <Field label="Start"><TimePicker label="Start" text={p.start} onText={v => placementAt(p.key, { start: v })} /></Field>
                <Field label="End"><TimePicker label="End" end text={p.end} onText={v => placementAt(p.key, { end: v })} /></Field>
              </div>
              <div class="flex flex-wrap gap-x-4">
                <Check label="Notify at start" checked={p.notify_start} onChange={v => placementAt(p.key, { notify_start: v })} />
                <Check label="at end" checked={p.notify_end} onChange={v => placementAt(p.key, { notify_end: v })} />
              </div>
            </div>
          ))}
          <Button class="self-start" onClick={() => setPlacements(rows => [...rows, newPlacement(day)])}>+ Add time</Button>
        </div>
      )}

      {when === "date" && (
        <div class="flex flex-col gap-3">
          <div class="grid grid-cols-[1fr_112px] gap-2">
            <Field label="Start"><DatePicker label="Start" today={today} text={dated.start_date} onText={v => date({ start_date: v })} /></Field>
            {!dated.all_day && <Field label="Time"><TimePicker label="Start time" text={dated.start_time} onText={v => date({ start_time: v })} /></Field>}
          </div>
          <div class="grid grid-cols-[1fr_112px] gap-2">
            <Field label="End"><DatePicker label="End" today={today} text={dated.end_date} onText={v => date({ end_date: v })} /></Field>
            {!dated.all_day && <Field label="Time"><TimePicker label="End time" end text={dated.end_time} onText={v => date({ end_time: v })} /></Field>}
          </div>
          <div class="flex flex-wrap gap-x-4">
            <Check label="All day" checked={dated.all_day} onChange={v => date({ all_day: v })} />
            <Check label="Notify" checked={dated.notify} onChange={v => date({ notify: v })} />
          </div>
          <div class="grid grid-cols-[96px_1fr] items-end gap-2">
            <Field label="Warn before">
              <TextInput inputMode="numeric" value={dated.warn} onInput={e => date({ warn: e.currentTarget.value })} class="font-mono" />
            </Field>
            <Segment label="Warn unit" class="mb-1.5" options={UNITS} isOn={u => u === dated.warn_unit} onPick={u => date({ warn_unit: u })} />
          </div>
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
