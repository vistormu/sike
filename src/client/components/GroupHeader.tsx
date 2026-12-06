import { cx } from "../lib/ui";

// a section label with an optional count. with onToggle it collapses its group.
export function GroupHeader({ label, count, open, onToggle, class: cls }: {
  label: string; count?: number; open?: boolean; onToggle?: () => void; class?: string;
}) {
  const body = (
    <>
      {onToggle && <span class="w-3 font-mono">{open ? "▾" : "▸"}</span>}
      <span>{label}</span>
      {count !== undefined && <span class="font-mono text-mono">{count}</span>}
    </>
  );
  const base = cx("flex h-8 items-center gap-2 border-b border-divider text-label uppercase text-text-muted", cls);
  if (!onToggle) return <h2 class={base}>{body}</h2>;
  return <button type="button" aria-expanded={open} onClick={onToggle} class={cx(base, "w-full text-left")}>{body}</button>;
}
