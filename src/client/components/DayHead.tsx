import type { LocalDate } from "../../shared/types";
import { isoWeekday } from "../../shared/time";
import { cx, WEEKDAY_SHORT } from "../lib/ui";

// the number sits in a box. picked: butter. today when another day is picked:
// ink border, no fill. otherwise a transparent border so nothing moves.
export function DayHead({ date, picked, today, onPick }: {
  date: LocalDate; picked: boolean; today: boolean; onPick?: () => void;
}) {
  const box = cx(
    "flex size-10 items-center justify-center border-2 text-title",
    picked ? "border-border bg-accent" : today ? "border-border" : "border-transparent",
  );
  const body = (
    <>
      <span class={cx("text-label uppercase", !(picked || today) && "text-text-muted")}>{WEEKDAY_SHORT[isoWeekday(date) - 1]}</span>
      <span class={box}>{Number(date.slice(8, 10))}</span>
    </>
  );
  const cls = "flex w-full flex-col items-center gap-1";
  if (!onPick) return <div class={cls}>{body}</div>;
  return <button type="button" aria-pressed={picked} onClick={onPick} class={cls}>{body}</button>;
}
