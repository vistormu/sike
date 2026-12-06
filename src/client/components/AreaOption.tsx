import type { Area } from "../../shared/types";
import { areaFill } from "../lib/ui";

// one area in the task form's area picker: a color square (checked when
// picked) and the name.
export function AreaOption({ area, selected, onPick }: { area: Area; selected: boolean; onPick: () => void }) {
  return (
    <button type="button" aria-pressed={selected} onClick={onPick} class="flex h-10 items-center gap-2 text-left text-body">
      <span class="flex size-7 shrink-0 items-center justify-center border-2 border-border text-strong" style={{ background: areaFill(area.color) }}>
        {selected ? "✓" : ""}
      </span>
      <span class="min-w-0 truncate">{area.name}</span>
    </button>
  );
}
