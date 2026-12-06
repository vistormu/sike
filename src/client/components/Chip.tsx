import type { AreaColor } from "../../shared/types";
import { areaFill, cx } from "../lib/ui";

// an untimed dated task (all day, deadline, stretch) in a day's chip lane.
// fit: as wide as its label (phone), otherwise the column's width.
export function Chip({ name, color, selected, fit, onTap, onOpen }: {
  name: string; color?: AreaColor; selected: boolean; fit?: boolean; onTap: () => void; onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-task
      onClick={onTap}
      onDblClick={onOpen}
      class={cx("block h-[26px] min-w-0 truncate border-2 border-border px-1.5 text-left text-label uppercase tracking-[0.04em]", fit ? "max-w-full" : "w-full")}
      style={{ background: selected ? "var(--color-accent)" : areaFill(color) }}
    >
      {name}
    </button>
  );
}
