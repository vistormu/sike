import { useMemo, useState } from "preact/hooks";
import { Swatch } from "../components/Swatch";
import { GroupHeader } from "../components/GroupHeader";
import { Row } from "../components/Row";
import { showDate } from "../lib/datetime";
import { groupUpcoming, upcomingItems, type UpcomingItem } from "../lib/lists";
import { Header } from "./Header";
import type { ScreenProps } from "./types";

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
          meta={`${showDate(item.date, today)}${item.time ? ` ${item.time}` : ""}`}
          metaClass={item.near ? "text-danger font-bold" : undefined}>
          {item.task.name}
        </Row>
      </li>
    );
  };

  return (
    <div class="pb-24 md:pb-6">
      <Header title="Upcoming" />
      <div class="flex max-w-2xl flex-col gap-4 px-4 md:px-6">
        {past.length > 0 && (
          <section>
            <GroupHeader label="Past" count={past.length} open={pastOpen} onToggle={() => setPastOpen(!pastOpen)} />
            {pastOpen && <ul>{past.map(row)}</ul>}
          </section>
        )}
        {groups.map(g => (
          <section key={g.label}>
            <GroupHeader label={g.label} />
            <ul>{g.items.map(row)}</ul>
          </section>
        ))}
        {groups.length === 0 && past.length === 0 && <p class="text-text-muted">nothing dated</p>}
      </div>
    </div>
  );
}
