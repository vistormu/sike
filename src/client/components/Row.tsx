import type { ComponentChildren, JSX } from "preact";
import { cx } from "../lib/ui";

// a list row. selected: a butter plate with a 2px ink border 8px out to the
// sides (plate "row"), or spanning a card with top and bottom rules (plate "card"),
// which overlap the 1px row dividers so both rules stay a crisp 2px.
export function Row({ selected = false, plate = "row", lead, meta, subClass, sub, children, onTap, onOpen, ...rest }: {
  selected?: boolean; plate?: "row" | "card"; lead?: ComponentChildren; meta?: ComponentChildren; subClass?: string; sub?: string;
  children: ComponentChildren; onTap: () => void; onOpen?: () => void;
} & Omit<JSX.HTMLAttributes<HTMLButtonElement>, "onClick" | "onDblClick" | "children">) {
  return (
    <button
      type="button"
      data-task
      onClick={onTap}
      onDblClick={onOpen}
      class={cx(
        "relative flex min-h-[60px] items-center gap-3 py-2 text-left",
        plate === "row" ? "-mx-2 w-[calc(100%+16px)] border-2 px-1.5" : "-mb-px w-full border-y-2 px-3 [li:not(:first-child)>&]:-mt-px [li:first-child>&]:-mt-0.5 [li:first-child>&]:min-h-[62px] [li:first-child>&]:pt-2.5",
        selected ? "border-border bg-accent" : "border-transparent",
      )}
      {...rest}
    >
      {lead}
      <span class="min-w-0 flex-1">
        <span class="block truncate">{children}</span>
        {sub && <span class={cx("block truncate font-mono text-mono", subClass ?? "text-text-muted")}>{sub}</span>}
      </span>
      {meta !== undefined && <span class="shrink-0 font-mono text-mono text-text-muted">{meta}</span>}
    </button>
  );
}
