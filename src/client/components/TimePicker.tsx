import { useEffect, useRef, useState } from "preact/hooks";
import type { ClockTime } from "../../shared/types";
import { parseTime } from "../lib/datetime";
import { cx } from "../lib/ui";
import { TextInput } from "./Field";
import { focusOption, POPOVER, useClamp, usePopover } from "./popover";

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0"));
const MINUTES = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, "0"));

const label = "block text-label uppercase text-text-muted";
const cell = "h-9 w-9 border-2 font-mono text-[14px]";

// the picked cell is butter; a reference cell (the start, shown in an end
// picker) is cream with a dashed border, and stays dashed when it is also picked.
const look = (on: boolean, ref: boolean) =>
  on ? (ref ? "border-dashed border-border bg-accent" : "border-border bg-accent")
    : ref ? "border-dashed border-border bg-bg" : "border-transparent";

// a typed 24h time field with an hour grid and a 5-minute grid (6 columns).
// it holds the typed text; text that does not parse stays put and the form
// refuses to save. reference is the start time an end picker marks.
export function TimePicker({ text, onText, label: name, end = false, reference = null }: {
  text: string; onText: (text: string) => void; label: string; end?: boolean; reference?: ClockTime | null;
}) {
  const value = parseTime(text, end);
  const { open, setOpen, close, wrapper } = usePopover();
  const panel = useRef<HTMLDivElement>(null);
  useClamp(open, panel);
  const [focusIn, setFocusIn] = useState(false);
  useEffect(() => { if (open && focusIn) { focusOption(panel.current); setFocusIn(false); } }, [open, focusIn]);
  const hour = value?.slice(0, 2);
  const minute = value?.slice(3, 5);
  const refHour = reference?.slice(0, 2);
  // an off-grid start minute (18:32) marks the 5-minute cell it falls in (18:30).
  const refMinute = reference ? String(Math.floor(Number(reference.slice(3, 5)) / 5) * 5).padStart(2, "0") : undefined;

  // arrows walk the cells: left/right by one, up/down by a row, inside one grid.
  function walk(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -6, ArrowDown: 6 }[e.key];
    if (!step) return;
    e.preventDefault();
    const el = e.target as HTMLElement;
    const group = [...el.parentElement!.children] as HTMLElement[];
    group[group.indexOf(el) + step]?.focus();
  }

  const grid = (title: string, items: string[], on: string | undefined, ref: string | undefined, pick: (v: string) => void) => (
    <div>
      <span class={label}>{title}</span>
      <div role="group" aria-label={title} class="mt-2 grid grid-cols-6 gap-1" onKeyDown={walk}>
        {items.map(v => (
          <button key={v} type="button" data-option aria-pressed={v === on} onClick={() => pick(v)} class={cx(cell, look(v === on, v === ref))}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );

  return (
    <div {...wrapper} class="relative min-w-0 flex-1">
      <TextInput
        small
        aria-label={name}
        aria-haspopup="dialog"
        aria-expanded={open}
        inputMode="numeric"
        value={text}
        onInput={e => onText(e.currentTarget.value)}
        onClick={() => setOpen(true)}
        onBlur={() => { if (value && text !== value) onText(value); }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setFocusIn(true); }
          if (e.key === "Enter") { e.preventDefault(); if (value) onText(value); setOpen(false); }
        }}
      />
      {open && (
        <div ref={panel} role="dialog" aria-label={name.endsWith("time") ? name : `${name} time`} class={cx(POPOVER, "left-0 flex w-[264px] flex-col gap-2 p-3")} onMouseDown={e => e.preventDefault()}>
          {grid("Hour", HOURS, hour, refHour, h => onText(`${h}:${minute ?? "00"}`))}
          {grid("Minute", MINUTES, minute, refMinute, m => { onText(`${hour ?? refHour ?? "09"}:${m}`); close(true); })}
        </div>
      )}
    </div>
  );
}
