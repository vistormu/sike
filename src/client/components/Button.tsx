import type { JSX } from "preact";
import { cx } from "../lib/ui";

export type ButtonVariant = "primary" | "default" | "danger" | "ghost";

const VARIANTS: Record<ButtonVariant, string> = {
  // the only raised element of a view. pressed drops the shadow and moves into its place.
  primary: "bg-accent border-border shadow-raised active:translate-x-[3px] active:translate-y-[3px] active:shadow-none",
  default: "bg-surface border-border",
  danger: "bg-danger border-border",
  ghost: "bg-transparent border-transparent hover:border-border",
};

// 36px tall; square buttons are 36px (or 48px when size is 48).
export function Button({ variant = "default", square, size = 36, class: cls, type = "button", ...rest }:
  JSX.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; square?: boolean; size?: 36 | 48 | 56 }) {
  return (
    <button
      type={type}
      class={cx(
        "inline-flex shrink-0 select-none items-center justify-center gap-2 border-2 text-strong whitespace-nowrap disabled:opacity-40",
        size === 56 ? "h-14" : size === 48 ? "h-12" : "h-9",
        square ? (size === 56 ? "w-14" : size === 48 ? "w-12" : "w-9") : "px-4",
        VARIANTS[variant],
        cls as string,
      )}
      {...rest}
    />
  );
}
