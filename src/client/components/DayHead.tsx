import type { LocalDate } from "../../shared/types";
import { isoWeekday } from "../../shared/time";
import { cx, WEEKDAY_SHORT } from "../lib/ui";

// picked: butter box. today when another day is picked: ink border, no fill.
// otherwise a transparent border so nothing moves.
export function DayHead({ date, picked, today, onPick }: {
  date: LocalDate; picked: boolean; today: boolean; onPick?: () => void;
}) {
  const cls = cx(
    "flex w-full flex-col items-center border-2 py-1",
    picked ? "border-border bg-accent" : today ? "border-border" : "border-transparent",
  );
  const body = (
    <>
      <span class="text-label uppercase">{WEEKDAY_SHORT[isoWeekday(date) - 1]}</span>
      <span class="text-title">{Number(date.slice(8, 10))}</span>
    </>
  );
  if (!onPick) return <div class={cls}>{body}</div>;
  return <button type="button" aria-pressed={picked} onClick={onPick} class={cls}>{body}</button>;
}
