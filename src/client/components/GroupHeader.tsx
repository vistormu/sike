import type { AreaColor } from "../../shared/types";
import { cx } from "../lib/ui";
import { Swatch } from "./Swatch";

// a section label. with a color it names an area (ink label, color square, muted
// count); with onToggle it is the collapsible Past row.
export function GroupHeader({ label, count, color, open, onToggle, class: cls }: {
  label: string; count?: number; color?: AreaColor; open?: boolean; onToggle?: () => void; class?: string;
}) {
  const body = onToggle ? (
    <>
      <span>{label} · {count}</span>
      <span class="font-mono">{open ? "v" : ">"}</span>
    </>
  ) : (
    <>
      {color && <Swatch color={color} />}
      <span class={color ? "text-text" : undefined}>{label}</span>
      {count !== undefined && <span class="font-mono text-mono text-text-muted">{count}</span>}
    </>
  );
  const base = cx("flex h-4 items-center gap-2 text-label uppercase text-text-muted", cls);
  if (!onToggle) return <h2 class={base}>{body}</h2>;
  return <button type="button" aria-expanded={open} onClick={onToggle} class={cx(base, "text-left")}>{body}</button>;
}
