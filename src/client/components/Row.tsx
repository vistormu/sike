import type { ComponentChildren, JSX } from "preact";
import { cx } from "../lib/ui";

// a list row. selected: a butter plate with a 2px ink border 8px out to the
// sides (plate "row"), or spanning a card with top and bottom rules (plate "card").
export function Row({ selected = false, plate = "row", lead, meta, metaClass, children, onTap, onOpen, ...rest }: {
  selected?: boolean; plate?: "row" | "card"; lead?: ComponentChildren; meta?: ComponentChildren; metaClass?: string;
  children: ComponentChildren; onTap: () => void; onOpen?: () => void;
} & Omit<JSX.HTMLAttributes<HTMLButtonElement>, "onClick" | "onDblClick" | "children">) {
  return (
    <button
      type="button"
      data-task
      onClick={onTap}
      onDblClick={onOpen}
      class={cx(
        "relative flex min-h-11 items-center gap-3 py-2 text-left",
        plate === "row" ? "-mx-2 w-[calc(100%+16px)] border-2 px-2" : "w-full border-y-2 px-3",
        selected ? "border-border bg-accent" : "border-transparent",
      )}
      {...rest}
    >
      {lead}
      <span class="min-w-0 flex-1 truncate">{children}</span>
      {meta !== undefined && <span class={cx("shrink-0 font-mono text-mono", metaClass ?? "text-text-muted")}>{meta}</span>}
    </button>
  );
}
