import type { AreaColor } from "../../shared/types";
import { areaFill, cx } from "../lib/ui";

// an untimed dated task (all day, deadline, stretch) in a day's chip lane.
export function Chip({ name, color, selected, onTap, onOpen }: {
  name: string; color?: AreaColor; selected: boolean; onTap: () => void; onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-task
      onClick={onTap}
      onDblClick={onOpen}
      class="block h-6 w-full min-w-0 truncate border-2 border-border px-1.5 text-left text-strong"
      style={{ background: selected ? "var(--color-accent)" : areaFill(color) }}
    >
      {name}
    </button>
  );
}
