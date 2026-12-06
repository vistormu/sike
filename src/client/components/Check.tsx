import { cx } from "../lib/ui";

export function Check({ checked, onChange, label }: { checked: boolean; onChange: (checked: boolean) => void; label: string }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={() => onChange(!checked)} class="flex h-9 items-center gap-2 text-body">
      <span class={cx("flex size-5 items-center justify-center border-2 border-border text-strong", checked ? "bg-text text-surface" : "bg-surface")}>
        {checked ? "✓" : ""}
      </span>
      {label}
    </button>
  );
}
