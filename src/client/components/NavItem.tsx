import type { ComponentChildren } from "preact";
import { cx } from "../lib/ui";

// desktop sidebar link.
export function NavItem({ href, active, onGo, children }: {
  href: string; active: boolean; onGo: () => void; children: ComponentChildren;
}) {
  return (
    <a
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={e => { e.preventDefault(); onGo(); }}
      class={cx("flex h-9 items-center border-2 px-3 text-strong", active ? "border-border bg-accent" : "border-transparent")}
    >
      {children}
    </a>
  );
}
