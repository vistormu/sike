import type { AreaColor } from "../../shared/types";
import { cx } from "../lib/ui";
import { Swatch } from "./Swatch";

// phone bottom tab bar link: a color square over the label.
export function TabItem({ href, active, onGo, color, children }: {
  href: string; active: boolean; onGo: () => void; color: AreaColor; children: string;
}) {
  return (
    <a
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={e => { e.preventDefault(); onGo(); }}
      class={cx("flex h-[52px] flex-col items-center justify-center gap-1 border-2 text-label uppercase", active ? "border-border bg-accent" : "border-transparent text-text-muted")}
    >
      <Swatch color={color} />
      {children}
    </a>
  );
}
