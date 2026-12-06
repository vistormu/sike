import type { ComponentChildren } from "preact";

// a screen's title row; actions sit at its right end.
export function Header({ title, children }: { title: string; children?: ComponentChildren }) {
  return (
    <header class="flex min-h-16 items-center gap-2 px-4 pt-4 pb-2 md:px-6">
      <h1 class="min-w-0 flex-1 truncate text-display">{title}</h1>
      {children}
    </header>
  );
}
