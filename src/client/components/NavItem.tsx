import type { AreaColor } from "../../shared/types";
import { cx } from "../lib/ui";
import { Swatch } from "./Swatch";

// desktop sidebar link: a color square, the label, and a muted count.
export function NavItem({ href, active, onGo, color, count, children }: {
  href: string; active: boolean; onGo: () => void; color: AreaColor; count?: number; children: string;
}) {
  return (
    <a
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={e => { e.preventDefault(); onGo(); }}
      class={cx("flex h-11 items-center gap-3 border-2 px-3 text-body", active ? "border-border bg-accent" : "border-transparent")}
    >
      <Swatch color={color} />
      <span class="flex-1">{children}</span>
      {count !== undefined && <span class="font-mono text-mono text-text-muted">{count}</span>}
    </a>
  );
}
