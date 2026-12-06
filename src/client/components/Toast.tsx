import type { Toast as ToastData } from "../store";
import { cx } from "../lib/ui";

// the one floating message: info in ink, error in danger, undo with a 44px target.
export function Toast({ toast, onUndo, onDismiss, raised }: {
  toast: ToastData; onUndo: () => void; onDismiss: () => void; raised: boolean;
}) {
  const error = toast.kind === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      class={cx(
        "fixed left-1/2 z-40 flex min-h-11 w-[calc(100%-32px)] max-w-md -translate-x-1/2 items-center gap-2 border-2 border-border pl-4",
        raised ? "bottom-[64px]" : "bottom-6",
        error ? "bg-danger text-text" : "bg-text text-surface",
      )}
    >
      <span class="min-w-0 flex-1 py-2">{toast.message}</span>
      {toast.undo && <button type="button" onClick={onUndo} class="h-11 px-4 text-strong uppercase">Undo</button>}
      {error && <button type="button" aria-label="dismiss" onClick={onDismiss} class="h-11 w-11 text-strong">✕</button>}
    </div>
  );
}
