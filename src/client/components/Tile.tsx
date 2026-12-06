import type { AreaColor } from "../../shared/types";
import { areaFill } from "../lib/ui";

// a someday wish.
export function Tile({ name, color, selected, onTap, onOpen }: {
  name: string; color?: AreaColor; selected: boolean; onTap: () => void; onOpen: () => void;
}) {
  return (
    <button
      type="button"
      data-task
      onClick={onTap}
      onDblClick={onOpen}
      class="min-h-20 border-2 border-border p-3 text-left text-strong break-words"
      style={{ background: selected ? "var(--color-accent)" : areaFill(color) }}
    >
      {name}
    </button>
  );
}
