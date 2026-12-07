import { cx } from "../lib/ui";

// segments inside one 2px bordered white box, no gap and no dividers (the butter
// fill marks the picked ones). 36px tall. single or multi pick.
export function Segment<T extends string | number>({ options, isOn, onPick, label, class: cls }: {
  options: readonly { value: T; label: string }[]; isOn: (value: T) => boolean; onPick: (value: T) => void;
  label?: string; class?: string;
}) {
  return (
    <div role="group" aria-label={label} class={cx("flex min-w-0 border-2 border-border bg-surface", cls)}>
      {options.map(o => (
        <button
          key={String(o.value)}
          type="button"
          aria-pressed={isOn(o.value)}
          onClick={() => onPick(o.value)}
          class={cx("h-8 min-w-0 flex-1 px-2 text-strong whitespace-nowrap", isOn(o.value) ? "bg-accent" : "text-text-muted")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
