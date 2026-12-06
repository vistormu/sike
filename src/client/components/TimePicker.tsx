import { useEffect, useRef, useState } from "preact/hooks";
import { fromMinutes } from "../../shared/time";
import { parseTime } from "../lib/datetime";
import { cx } from "../lib/ui";
import { TextInput } from "./Field";
import { focusOption, POPOVER, usePopover } from "./popover";

// a typed 24h time field with a half-hour list. 24:00 only for ends. it holds
// the typed text; text that does not parse stays put and the form refuses to save.
export function TimePicker({ text, onText, label, end = false }: {
  text: string; onText: (text: string) => void; label: string; end?: boolean;
}) {
  const value = parseTime(text, end);
  const { open, setOpen, close, wrapper } = usePopover();
  const list = useRef<HTMLDivElement>(null);
  const [focusIn, setFocusIn] = useState(false);
  useEffect(() => {
    if (!open || !list.current) return;
    const at = list.current.querySelector<HTMLElement>("[aria-pressed=true]") ?? list.current.children[18] as HTMLElement | undefined;
    if (at) list.current.scrollTop = at.offsetTop;
    if (focusIn) { focusOption(list.current); setFocusIn(false); }
  }, [open, focusIn]);
  const times = Array.from({ length: 48 }, (_, i) => fromMinutes((i + (end ? 1 : 0)) * 30));

  return (
    <div {...wrapper} class="relative">
      <TextInput
        aria-label={label}
        aria-haspopup="listbox"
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
        class="font-mono"
      />
      {open && (
        <div ref={list} class={cx(POPOVER, "max-h-60 w-full overflow-y-auto")} onMouseDown={e => e.preventDefault()}
          onKeyDown={e => {
            if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
            e.preventDefault();
            const el = (e.target as HTMLElement)[e.key === "ArrowDown" ? "nextElementSibling" : "previousElementSibling"];
            (el as HTMLElement | null)?.focus();
          }}>
          {times.map(t => (
            <button
              key={t}
              type="button"
              data-option
              aria-pressed={t === value}
              onClick={() => { onText(t); close(true); }}
              class={cx("block h-9 w-full border-2 px-3 text-left font-mono text-mono", t === value ? "border-border bg-accent" : "border-transparent")}
            >
              {t}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
