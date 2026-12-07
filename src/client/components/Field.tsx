import type { ComponentChildren, JSX } from "preact";
import { cx } from "../lib/ui";

// a labelled control. labels name fields; there is no hint text.
export function Field({ label, children, class: cls }: { label: string; children: ComponentChildren; class?: string }) {
  return (
    <label class={cx("flex min-w-0 flex-col gap-2", cls)}>
      <span class="text-label uppercase text-text-muted">{label}</span>
      {children}
    </label>
  );
}

// the 48px input box; small is the 36px one (dates, times, reminders).
export function TextInput({ class: cls, small, ...rest }: JSX.InputHTMLAttributes<HTMLInputElement> & { small?: boolean }) {
  return (
    <input
      type="text"
      autocomplete="off"
      class={cx(small ? "h-9" : "h-12", "w-full min-w-0 border-2 border-border bg-surface px-3 text-body outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-border", cls as string)}
      {...rest}
    />
  );
}
