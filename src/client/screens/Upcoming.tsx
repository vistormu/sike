import { useMemo, useState } from "preact/hooks";
import { daysBetween } from "../../shared/time";
import type { LocalDate } from "../../shared/types";
import { GroupHeader } from "../components/GroupHeader";
import { Row } from "../components/Row";
import { Swatch } from "../components/Swatch";
import { showDate } from "../lib/datetime";
import { groupUpcoming, upcomingItems, type UpcomingItem } from "../lib/lists";
import { Header } from "./Header";
import type { ScreenProps } from "./types";

const span = (a: string | null, b: string | null) => (a && b ? `${a}–${b}` : (a ?? b ?? ""));

// the muted line under a name: when it is, in the app's own words.
function describe({ task: t, date, time, near }: UpcomingItem, today: LocalDate): string {
  const day = (d: LocalDate) => showDate(d, today);
  if (t.start_date && t.end_date && t.start_date !== t.end_date) {
    return `${day(t.start_date)} – ${day(t.end_date)} · ${daysBetween(t.start_date, t.end_date) + 1} days`;
  }
  if (t.all_day) return `${day(date)} · all day`;
  if (t.start_date && t.end_date) return `${day(date)} · ${span(t.start_time, t.end_time)}`.replace(/ · $/, "");
  const left = daysBetween(today, date);
  const soon = near ? ` · ${left <= 0 ? "today" : left === 1 ? "tomorrow" : `in ${left} days`}` : "";
  return `Due ${day(date)}${time ? ` ${time}` : ""}${soon}`;
}

export function Upcoming({ state, today, selected, tap, open }: ScreenProps) {
  const [pastOpen, setPastOpen] = useState(false);
  const { past, groups } = useMemo(() => groupUpcoming(upcomingItems(state.tasks, today), today), [state.tasks, today]);
  const colors = new Map(state.areas.map(a => [a.id, a.color]));

  const row = (item: UpcomingItem) => {
    const color = colors.get(item.task.area_id);
    return (
      <li key={item.task.id} class="border-t border-divider first:border-t-0">
        <Row selected={selected === item.task.id} onTap={() => tap(item.task.id)} onOpen={() => open(item.task.id)}
          lead={color && <Swatch color={color} />}
          sub={describe(item, today)} subClass={item.near ? "text-danger" : undefined}>
          {item.task.name}
        </Row>
      </li>
    );
  };

  return (
    <div class="pb-24 md:pb-6">
      <Header title="Upcoming" />
      <div class="flex max-w-[704px] flex-col gap-6 px-4 pt-6 md:px-8">
        {groups.map(g => (
          <section key={g.label} class="flex flex-col gap-1">
            <GroupHeader label={g.label} />
            <ul>{g.items.map(row)}</ul>
          </section>
        ))}
        {past.length > 0 && (
          <section>
            <GroupHeader label="Past" count={past.length} open={pastOpen} onToggle={() => setPastOpen(!pastOpen)} />
            {pastOpen && <ul class="pt-1">{past.map(row)}</ul>}
          </section>
        )}
        {groups.length === 0 && past.length === 0 && <p class="text-text-muted">nothing dated</p>}
      </div>
    </div>
  );
}
