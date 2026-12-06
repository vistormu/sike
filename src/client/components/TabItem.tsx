import type { ComponentChildren } from "preact";
import { cx } from "../lib/ui";

// phone bottom tab bar link.
export function TabItem({ href, active, onGo, children }: {
  href: string; active: boolean; onGo: () => void; children: ComponentChildren;
}) {
  return (
    <a
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={e => { e.preventDefault(); onGo(); }}
      class={cx("flex h-11 items-center justify-center border-2 text-label uppercase", active ? "border-border bg-accent" : "border-transparent")}
    >
      {children}
    </a>
  );
}
