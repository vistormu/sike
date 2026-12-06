import type { Area } from "../../shared/types";
import { cx } from "../lib/ui";
import { Swatch } from "./Swatch";

// one area in the task form's area picker.
export function AreaOption({ area, selected, onPick }: { area: Area; selected: boolean; onPick: () => void }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onPick}
      class={cx("flex h-9 items-center gap-2 border-2 px-2 text-strong", selected ? "border-border bg-accent" : "border-transparent")}
    >
      <Swatch color={area.color} />
      {area.name}
    </button>
  );
}
