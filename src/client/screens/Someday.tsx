import { useMemo } from "preact/hooks";
import { GroupHeader } from "../components/GroupHeader";
import { Tile } from "../components/Tile";
import { groupByArea } from "../lib/lists";
import { Header } from "./Header";
import type { ScreenProps } from "./types";

export function Someday({ state, selected, tap, open }: ScreenProps) {
  const groups = useMemo(() => groupByArea(state.areas, state.tasks, "someday"), [state.areas, state.tasks]);
  return (
    <div class="pb-24 md:pb-6">
      <Header title="Someday" />
      <div class="flex flex-col gap-8 px-4 pt-6 md:px-8">
        {groups.map(({ area, tasks }) => (
          <section key={area.id} class="flex flex-col gap-2.5">
            <GroupHeader label={area.name} count={tasks.length} color={area.color} />
            <div class="grid grid-cols-2 gap-4 md:grid-cols-[repeat(auto-fill,234px)]">
              {tasks.map(t => (
                <Tile key={t.id} name={t.name} color={area.color} selected={selected === t.id} onTap={() => tap(t.id)} onOpen={() => open(t.id)} />
              ))}
            </div>
          </section>
        ))}
        {groups.length === 0 && <p class="text-text-muted">no wishes</p>}
      </div>
    </div>
  );
}
