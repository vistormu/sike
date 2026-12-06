import { type ComponentChildren, createContext } from "preact";
import { useContext } from "preact/hooks";
import { Button } from "../components/Button";

// the view's primary action (desktop: + New task) or the profile (phone). set by the app shell.
export const HeaderSlot = createContext<ComponentChildren>(null);

// a screen's title row: optional back button, title with an optional muted
// subtitle, then actions and the shell's slot at the right end.
export function Header({ title, subtitle, back, rule = true, slot = true, children }: {
  title: string; subtitle?: string; back?: () => void; rule?: boolean; slot?: boolean; children?: ComponentChildren;
}) {
  const shell = useContext(HeaderSlot);
  return (
    <header class={`flex min-h-[78px] items-center gap-2 px-4 pt-6 pb-4 md:pl-8 md:pr-6 ${rule ? "border-b-2 border-border" : ""}`}>
      {back && <Button square class="md:hidden" aria-label="back" onClick={back}>&lt;</Button>}
      <h1 class="min-w-0 truncate text-display">{title}</h1>
      {subtitle && <span class="hidden min-w-0 flex-1 truncate pt-2 text-body text-text-muted md:block">{subtitle}</span>}
      <span class="flex-1" />
      {children}
      {slot && shell}
    </header>
  );
}
