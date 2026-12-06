import { useEffect, useMemo, useRef } from "preact/hooks";
import { buildWeek, type WeekDay } from "../../shared/occurrences";
import { addDays } from "../../shared/time";
import type { LocalDate } from "../../shared/types";
import { Button } from "../components/Button";
import { Chip } from "../components/Chip";
import { DayHead } from "../components/DayHead";
import { TaskBlock } from "../components/TaskBlock";
import { monthLabel } from "../lib/datetime";
import { gridHeight, HOUR_PX, hourMarks, layoutBlocks, maxColumns, nowTop, PHONE_COLUMN_PX } from "../lib/week";
import { Header } from "./Header";
import type { ScreenProps } from "./types";

export function Week({ state, today, wide, selected, tap, open, day, setDay, nowMinutes }: ScreenProps & {
  day: LocalDate; setDay: (day: LocalDate) => void; nowMinutes: number;
}) {
  const week = useMemo(() => buildWeek({ tasks: state.tasks, placements: state.placements }, day), [state.tasks, state.placements, day]);
  const colors = useMemo(() => new Map(state.areas.map(a => [a.id, a.color])), [state.areas]);
  const tasks = useMemo(() => new Map(state.tasks.map(t => [t.id, t])), [state.tasks]);
  const scroller = useRef<HTMLDivElement>(null);
  const height = gridHeight(week.hours);
  const now = nowTop(nowMinutes, week.hours);
  const days = wide ? week.days : week.days.filter(d => d.date === day);

  // open scrolled to now (or the top of the day when now is off the grid).
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = Math.max(0, (now ?? 0) - 2 * HOUR_PX);
  }, [wide]);

  const swipe = useRef<{ x: number; y: number } | null>(null);
  const touch = wide ? {} : {
    onTouchStart: (e: TouchEvent) => { const t = e.touches[0]; swipe.current = t ? { x: t.clientX, y: t.clientY } : null; },
    onTouchEnd: (e: TouchEvent) => {
      const t = e.changedTouches[0];
      const s = swipe.current;
      swipe.current = null;
      if (!t || !s) return;
      // a dense day scrolls sideways; leave that gesture to the scroller.
      const el = scroller.current;
      if (el && el.scrollWidth > el.clientWidth) return;
      const dx = t.clientX - s.x;
      if (Math.abs(dx) > 60 && Math.abs(dx) > 1.5 * Math.abs(t.clientY - s.y)) setDay(addDays(day, dx < 0 ? 1 : -1));
    },
  };

  const chips = (d: WeekDay) => d.chips.length > 0 && (
    <div class="flex max-h-[88px] flex-col gap-1 overflow-y-auto px-0.5 pb-1">
      {d.chips.map(o => (
        <Chip key={o.key} name={tasks.get(o.task_id)?.name ?? ""} color={colors.get(tasks.get(o.task_id)?.area_id ?? "")}
          selected={selected === o.task_id} onTap={() => tap(o.task_id)} onOpen={() => open(o.task_id)} />
      ))}
    </div>
  );

  return (
    <div class="flex h-full flex-col" {...touch}>
      <Header title={monthLabel(wide ? week.days[0]!.date : day)}>
        <Button variant="ghost" square aria-label="previous week" onClick={() => setDay(addDays(day, -7))}>‹</Button>
        <Button disabled={day === today} onClick={() => setDay(today)}>Today</Button>
        <Button variant="ghost" square aria-label="next week" onClick={() => setDay(addDays(day, 7))}>›</Button>
      </Header>

      <div class="flex border-b-2 border-border px-2 md:px-4">
        {wide && <div class="w-12 shrink-0" />}
        {week.days.map(d => (
          <div key={d.date} class="flex min-w-0 flex-1 flex-col gap-1 px-0.5 pb-1">
            <DayHead date={d.date} today={d.date === today}
              picked={wide ? d.date === today : d.date === day}
              onPick={wide ? undefined : () => setDay(d.date)} />
            {wide && chips(d)}
          </div>
        ))}
      </div>
      {!wide && days[0] && days[0].chips.length > 0 && <div class="border-b border-divider px-2 pt-1">{chips(days[0])}</div>}

      <div ref={scroller} class="min-h-0 flex-1 overflow-auto px-2 pt-2 pb-24 md:px-4 md:pb-6">
        <div class="flex" style={{ height: `${height + 8}px` }}>
          <div class="sticky left-0 z-[3] w-12 shrink-0 bg-bg">
            {hourMarks(week.hours).map((h, i) => (
              <span key={h} class="absolute -translate-y-1/2 font-mono text-mono text-text-muted" style={{ top: `${i * HOUR_PX}px` }}>
                {String(h).padStart(2, "0")}
              </span>
            ))}
          </div>
          {days.map(d => {
            const boxes = layoutBlocks(d.blocks, week.hours);
            const byKey = new Map(boxes.map(b => [b.key, b]));
            // phone: a dense cluster keeps readable columns and scrolls sideways.
            const minWidth = wide ? undefined : `${maxColumns(boxes) * PHONE_COLUMN_PX}px`;
            return (
            <div key={d.date} class="relative min-w-0 flex-1 border-l border-divider" style={{ height: `${height}px`, minWidth }}>
              {hourMarks(week.hours).map((h, i) => (
                <div key={h} class="absolute inset-x-0 border-t border-divider" style={{ top: `${i * HOUR_PX}px` }} />
              ))}
              <div class="absolute inset-x-0 border-t border-divider" style={{ top: `${height}px` }} />
              {d.blocks.map(b => {
                const task = tasks.get(b.task_id);
                const box = byKey.get(b.key);
                if (!box) return null;
                return (
                  <TaskBlock key={b.key} name={task?.name ?? ""} color={colors.get(task?.area_id ?? "")}
                    start={b.start_time!} end={b.end_time} top={box.top} height={box.height}
                    column={box.column} columns={box.columns} layout={wide ? "desktop" : "phone"}
                    selected={selected === b.task_id} onTap={() => tap(b.task_id)} onOpen={() => open(b.task_id)} />
                );
              })}
              {d.date === today && now !== null && (
                <div class="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-danger" style={{ top: `${now - 1}px` }} />
              )}
            </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
