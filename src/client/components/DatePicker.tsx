import { useEffect, useRef, useState } from "preact/hooks";
import type { LocalDate } from "../../shared/types";
import { monthGrid, monthLabel, parseDate, shiftMonth, showDate } from "../lib/datetime";
import { cx } from "../lib/ui";
import { Button } from "./Button";
import { TextInput } from "./Field";
import { focusOption, POPOVER, useClamp, usePopover } from "./popover";

// a typed date field with a monday-first month popover. it holds the typed
// text; text that does not parse stays put and the form refuses to save.
// reference is the start date an end picker marks (cream, dashed border).
export function DatePicker({ text, onText, today, label, reference = null, compact = false }: {
  text: string; onText: (text: string) => void; today: LocalDate; label: string; reference?: LocalDate | null;
  compact?: boolean; // compact: "Oct 15" for the inline date row
}) {
  const value = parseDate(text, today);
  // an empty end date opens on the start date's month so the reference shows.
  const start = value ?? reference ?? today;
  const [month, setMonth] = useState(start);
  const { open, setOpen, close, wrapper } = usePopover();
  const panel = useRef<HTMLDivElement>(null);
  useClamp(open, panel);
  const [focusIn, setFocusIn] = useState(false);
  useEffect(() => { if (open) setMonth(start); }, [open]);
  useEffect(() => { if (open && focusIn) { focusOption(panel.current); setFocusIn(false); } }, [open, focusIn]);

  function pick(date: LocalDate) {
    onText(showDate(date, today, compact));
    close(true);
  }

  return (
    <div {...wrapper} class="relative min-w-0 flex-1">
      <TextInput
        small
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        value={text}
        onInput={e => onText(e.currentTarget.value)}
        onClick={() => setOpen(true)}
        onBlur={() => { if (value && text !== showDate(value, today, compact)) onText(showDate(value, today, compact)); }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setFocusIn(true); }
          if (e.key === "Enter") { e.preventDefault(); if (value) onText(showDate(value, today, compact)); setOpen(false); }
        }}
      />
      {open && (
        <div ref={panel} role="dialog" aria-label={label} class={cx(POPOVER, "left-0 w-[280px] p-3")} onMouseDown={e => e.preventDefault()}>
          <div class="mb-3 flex items-center justify-between">
            <span class="text-strong">{monthLabel(month)}</span>
            <div class="flex gap-2">
              <Button square aria-label="previous month" onClick={() => setMonth(shiftMonth(month, -1))}>&lt;</Button>
              <Button square aria-label="next month" onClick={() => setMonth(shiftMonth(month, 1))}>&gt;</Button>
            </div>
          </div>
          <div class="grid grid-cols-7 text-center text-label uppercase text-text-muted">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} class="flex h-6 items-center justify-center">{d}</span>)}
          </div>
          <div class="grid grid-cols-7">
            {monthGrid(month).map(date => (
              <button
                key={date}
                type="button"
                data-option
                aria-pressed={date === value}
                aria-label={showDate(date, today)}
                onClick={() => pick(date)}
                class={cx(
                  "h-9 w-9 border-2 font-mono text-[14px]",
                  date === value ? "border-border bg-accent" : date === reference ? "border-dashed border-border bg-bg"
                    : date === today ? "border-border" : "border-transparent",
                  date.slice(0, 7) !== month.slice(0, 7) && "text-text-muted",
                )}
              >
                {Number(date.slice(8, 10))}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
