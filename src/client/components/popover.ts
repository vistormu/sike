import { useEffect, useRef, useState } from "preact/hooks";

// open state for a field's popover. it closes on a press outside, when focus
// leaves the wrapper, or on Escape (which hands focus back to the trigger:
// the wrapper's first focusable element).
export function usePopover() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const trigger = () => ref.current?.querySelector<HTMLElement>("input, button");
  const close = (refocus = false) => {
    setOpen(false);
    if (refocus) trigger()?.focus();
  };
  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const escape = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      close(true);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);
  // spread on the wrapper: tabbing into the options keeps it open, tabbing past closes it.
  const wrapper = {
    ref,
    onFocusOut: (e: FocusEvent) => {
      if (!ref.current?.contains(e.relatedTarget as Node | null)) setOpen(false);
    },
  };
  return { open, setOpen, close, ref, wrapper };
}

export const POPOVER = "absolute left-0 top-[calc(100%+4px)] z-30 border-2 border-border bg-surface";

// move focus into an open popover: the picked option, or the first one.
export function focusOption(root: HTMLElement | null) {
  const el = root?.querySelector<HTMLElement>("[aria-pressed=true]") ?? root?.querySelector<HTMLElement>("button[data-option]");
  el?.focus();
}
