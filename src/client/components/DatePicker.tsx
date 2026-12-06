import { useEffect, useRef, useState } from "preact/hooks";
import type { LocalDate } from "../../shared/types";
import { monthGrid, monthLabel, parseDate, shiftMonth, showDate } from "../lib/datetime";
import { cx } from "../lib/ui";
import { Button } from "./Button";
import { TextInput } from "./Field";
import { focusOption, POPOVER, usePopover } from "./popover";

// a typed date field with a monday-first month popover. it holds the typed
// text; text that does not parse stays put and the form refuses to save.
export function DatePicker({ text, onText, today, label }: {
  text: string; onText: (text: string) => void; today: LocalDate; label: string;
}) {
  const value = parseDate(text, today);
  const [month, setMonth] = useState(value ?? today);
  const { open, setOpen, close, wrapper } = usePopover();
  const panel = useRef<HTMLDivElement>(null);
  const [focusIn, setFocusIn] = useState(false);
  useEffect(() => { if (open) setMonth(value ?? today); }, [open]);
  useEffect(() => { if (open && focusIn) { focusOption(panel.current); setFocusIn(false); } }, [open, focusIn]);

  function pick(date: LocalDate) {
    onText(showDate(date, today));
    close(true);
  }

  return (
    <div {...wrapper} class="relative">
      <TextInput
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        value={text}
        onInput={e => onText(e.currentTarget.value)}
        onClick={() => setOpen(true)}
        onBlur={() => { if (value && text !== showDate(value, today)) onText(showDate(value, today)); }}
        onKeyDown={e => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setFocusIn(true); }
          if (e.key === "Enter") { e.preventDefault(); if (value) onText(showDate(value, today)); setOpen(false); }
        }}
      />
      {open && (
        <div ref={panel} role="dialog" aria-label={label} class={cx(POPOVER, "w-[288px] p-2")} onMouseDown={e => e.preventDefault()}>
          <div class="mb-2 flex items-center justify-between">
            <Button variant="ghost" square aria-label="previous month" onClick={() => setMonth(shiftMonth(month, -1))}>‹</Button>
            <span class="text-strong">{monthLabel(month)}</span>
            <Button variant="ghost" square aria-label="next month" onClick={() => setMonth(shiftMonth(month, 1))}>›</Button>
          </div>
          <div class="grid grid-cols-7 text-center text-label uppercase text-text-muted">
            {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <span key={i} class="py-1">{d}</span>)}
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
                  "h-9 border-2 font-mono text-mono",
                  date === value ? "border-border bg-accent" : date === today ? "border-border" : "border-transparent",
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
