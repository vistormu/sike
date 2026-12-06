import type { AreaColor } from "../../shared/types";
import { areaFill, cx } from "../lib/ui";

// a color square. as a button it is 48px, matching field inputs.
export function Swatch({ color, size = 16, onClick, label, class: cls }: {
  color: AreaColor; size?: number; onClick?: () => void; label?: string; class?: string;
}) {
  const style = { width: `${size}px`, height: `${size}px`, background: areaFill(color) };
  if (!onClick) return <span class={cx("inline-block shrink-0 border-2 border-border", cls)} style={style} />;
  return <button type="button" aria-label={label ?? color} onClick={onClick} class={cx("shrink-0 border-2 border-border", cls)} style={style} />;
}
