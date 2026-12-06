import type { AreaColor } from "../../shared/types";
import { areaFill, cx } from "../lib/ui";
import { hoursPlacement, type Layout } from "../lib/week";

// a timed task on the week grid. min 28px; hours under the title on desktop
// when there is room, inline at the end of the title line on phone.
export function TaskBlock({ name, color, start, end, top, height, column, columns, layout, selected, onTap, onOpen }: {
  name: string; color?: AreaColor; start: string; end: string | null; top: number; height: number;
  column: number; columns: number; layout: Layout; selected: boolean; onTap: () => void; onOpen: () => void;
}) {
  const hours = hoursPlacement(height, layout);
  const range = end ? `${start}–${end}` : start;
  return (
    <button
      type="button"
      data-task
      onClick={onTap}
      onDblClick={onOpen}
      class="absolute flex flex-col overflow-hidden border-2 border-border px-1.5 py-1 text-left"
      style={{
        top: `${top + 3}px`,
        height: `${Math.max(24, height - 6)}px`,
        left: `calc(${(column / columns) * 100}% + 3px)`,
        width: `calc(${100 / columns}% - 6px)`,
        background: selected ? "var(--color-accent)" : areaFill(color),
        zIndex: selected ? 2 : 1,
      }}
    >
      <span class={cx("flex min-w-0 items-baseline gap-2", hours === "inline" && "justify-between")}>
        <span class="min-w-0 truncate text-strong">{name}</span>
        {hours === "inline" && <span class="shrink-0 font-mono text-mono">{range}</span>}
      </span>
      {hours === "below" && <span class="truncate font-mono text-mono">{range}</span>}
    </button>
  );
}
