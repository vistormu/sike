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
      class="flex min-h-24 items-end border-2 border-border p-4 text-left text-title break-words"
      style={{ background: selected ? "var(--color-accent)" : areaFill(color) }}
    >
      {name}
    </button>
  );
}
