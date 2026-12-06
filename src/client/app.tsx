import { useEffect, useRef, useState } from "preact/hooks";
import { instantToWall } from "../shared/time";
import { type AreaColor, DEFAULT_TZ, type LocalDate, type TaskKind } from "../shared/types";
import { Button } from "./components/Button";
import { NavItem } from "./components/NavItem";
import { TabItem } from "./components/TabItem";
import { Toast } from "./components/Toast";
import { closeForm, formatRoute, openForm, parseRoute, pickedDay, type Route, type Tab, type TabRoute, TABS, withDay } from "./lib/route";
import { upcomingItems } from "./lib/lists";
import { cx } from "./lib/ui";
import { HeaderSlot } from "./screens/Header";
import { Pending } from "./screens/Pending";
import { Settings } from "./screens/Settings";
import { Someday } from "./screens/Someday";
import { TaskForm } from "./screens/TaskForm";
import type { ScreenProps } from "./screens/types";
import { Upcoming } from "./screens/Upcoming";
import { Week } from "./screens/Week";
import { Who } from "./screens/Who";
import { store, useStore } from "./store";

const LABELS: Record<Tab, string> = { week: "Week", upcoming: "Upcoming", pending: "Pending", someday: "Someday" };
const NAV_COLOR: Record<Tab, AreaColor> = { week: "sky", upcoming: "coral", pending: "mint", someday: "lavender" };
const PRESET: Record<Tab, TaskKind> = { week: "weekly", upcoming: "date", pending: "pending", someday: "someday" };

function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return instantToWall(now, DEFAULT_TZ);
}

function useWide() {
  const query = "(min-width: 768px)";
  const [wide, setWide] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const list = matchMedia(query);
    const change = () => setWide(list.matches);
    list.addEventListener("change", change);
    return () => list.removeEventListener("change", change);
  }, []);
  return wide;
}

function useRoute() {
  const read = () => parseRoute(location.pathname, location.search);
  const [route, setRoute] = useState<Route>(read);
  useEffect(() => {
    const pop = () => setRoute(read());
    addEventListener("popstate", pop);
    return () => removeEventListener("popstate", pop);
  }, []);
  const go = (next: Route, replace = false) => {
    const url = formatRoute(next);
    if (url !== location.pathname + location.search) history[replace ? "replaceState" : "pushState"](null, "", url);
    setRoute(next);
  };
  return [route, go] as const;
}

export function App() {
  const state = useStore();
  const [ready, setReady] = useState(false);
  const [route, go] = useRoute();
  const wide = useWide();
  const now = useNow();
  const today: LocalDate = now.date;
  const [selected, setSelected] = useState<string | null>(null);
  // focus goes back where it was when the task form closes.
  const returnFocus = useRef<HTMLElement | null>(null);
  const formOpen = route.screen !== "settings" && route.screen !== "who" && route.form !== null;
  useEffect(() => {
    if (formOpen) return;
    const el = returnFocus.current;
    returnFocus.current = null;
    if (el?.isConnected) el.focus();
  }, [formOpen]);
  const remember = () => { returnFocus.current = document.activeElement as HTMLElement | null; };

  useEffect(() => {
    store.boot().then(() => setReady(true), (error: Error) => store.showToast(error.message, "error"));
  }, []);

  const user = state.users.find(u => u.id === state.activeUserId) ?? null;
  const tab = route.screen !== "settings" && route.screen !== "who" ? route : null;
  const formTask = tab?.form?.id ? state.tasks.find(t => t.id === tab.form!.id) ?? null : null;

  // no person yet: who are you. a form for a task that is gone closes.
  useEffect(() => {
    if (!ready) return;
    if (!user && route.screen !== "who") go({ screen: "who", add: false }, true);
    else if (tab?.form?.id && !formTask) go(closeForm(tab), true);
  }, [ready, user, route, formTask]);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      if (tab?.form) go(closeForm(tab));
      else setSelected(null);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [route]);

  if (!ready) return <Toasts state={state} raised={false} />;

  if (route.screen === "who" || !user) {
    return (
      <>
        <Who state={state} add={route.screen === "who" && route.add}
          go={add => go({ screen: "who", add })} done={() => go({ screen: "week", day: null, form: null })} />
        <Toasts state={state} raised={false} />
      </>
    );
  }

  const here: TabRoute = tab ?? { screen: "week", day: null, form: null };
  const day = pickedDay(here, today);
  // the + hides while a toast floats where it would sit.
  const undoing = wide ? state.toasts.some(t => t.undo) : state.toasts.length > 0;
  const open = (id: string) => { remember(); setSelected(id); go(openForm(here, id)); };
  const props: ScreenProps = {
    state, today, wide, selected,
    tap: id => (selected === id ? open(id) : setSelected(id)),
    open,
  };
  const goTab = (t: Tab) => { setSelected(null); go({ screen: t, day: null, form: null }); };
  const newTask = () => { remember(); go(openForm(here, null)); };
  const closeTaskForm = () => go(closeForm(here));

  const screen =
    route.screen === "settings" ? <Settings state={state} user={user} back={() => go({ screen: "week", day: null, form: null })} leave={() => go({ screen: "who", add: false })} /> :
    here.screen === "week" ? <Week {...props} day={day} nowMinutes={now.minutes} setDay={d => go(withDay(here, d, today), true)} /> :
    here.screen === "upcoming" ? <Upcoming {...props} /> :
    here.screen === "pending" ? <Pending {...props} /> :
    <Someday {...props} />;

  const form = tab?.form && (tab.form.id === null || formTask) && (
    <TaskForm key={tab.form.id ?? `new:${tab.screen}`} state={state} today={today} day={day}
      kind={PRESET[tab.screen]} task={formTask} close={closeTaskForm} />
  );

  const profile = wide ? (
    <a href="/settings" onClick={e => { e.preventDefault(); go({ screen: "settings" }); }}
      aria-current={route.screen === "settings" ? "page" : undefined}
      class={cx("flex h-11 items-center gap-2 border-2 px-2.5 text-body", route.screen === "settings" ? "border-border bg-accent" : "border-transparent")}>
      <span class="text-title">{user.emoji}</span>
      <span class="min-w-0 flex-1 truncate">{user.name}</span>
      <span class="text-label uppercase text-text-muted">Settings</span>
    </a>
  ) : (
    <a href="/settings" aria-label="settings" onClick={e => { e.preventDefault(); go({ screen: "settings" }); }}
      class="flex size-9 items-center justify-center text-title">
      {user.emoji}
    </a>
  );
  const counts: Record<Tab, number | undefined> = {
    week: undefined,
    upcoming: upcomingItems(state.tasks, today).filter(i => !i.past).length,
    pending: state.tasks.filter(t => t.kind === "pending").length,
    someday: state.tasks.filter(t => t.kind === "someday").length,
  };
  // desktop: + New task in the header; phone: the profile (the + floats).
  const slot = wide
    ? (tab && !undoing && !form && <Button variant="primary" onClick={newTask}>+ New task</Button>)
    : (tab && profile);

  // a tap outside any task clears the selection.
  const deselect = (e: MouseEvent) => {
    if (!(e.target as Element).closest("[data-task]")) setSelected(null);
  };

  if (wide) {
    return (
      <HeaderSlot.Provider value={slot || null}>
        <div class="flex h-dvh">
          <aside class="flex w-[232px] shrink-0 flex-col gap-1 border-r-2 border-border px-4 pt-6 pb-4" inert={!!form}>
            <div class="mb-6 px-3 text-title">sike</div>
            {TABS.map(t => (
              <NavItem key={t} href={`/${t}`} active={route.screen === t} onGo={() => goTab(t)} color={NAV_COLOR[t]} count={counts[t]}>{LABELS[t]}</NavItem>
            ))}
            <span class="flex-1" />
            {profile}
          </aside>
          <main class="min-w-0 flex-1 overflow-y-auto" onClick={deselect} inert={!!form}>{screen}</main>
          {form && (
            <div class="fixed inset-0 z-30 flex justify-end bg-[rgba(20,20,20,0.25)]" onClick={e => { if (e.target === e.currentTarget) closeTaskForm(); }}>
              <section role="dialog" aria-modal="true" aria-label="task" class="flex w-[480px] max-w-full flex-col overflow-y-auto border-l-2 border-border bg-bg">{form}</section>
            </div>
          )}
          <Toasts state={state} raised={false} />
        </div>
      </HeaderSlot.Provider>
    );
  }

  return (
    <HeaderSlot.Provider value={slot || null}>
    <div class="flex h-dvh flex-col">
      <main class="relative min-h-0 flex-1 overflow-y-auto" onClick={deselect} inert={!!form}>
        {screen}
      </main>
      {route.screen !== "settings" && <nav class="grid shrink-0 grid-cols-4 gap-1 border-t-2 border-border bg-surface px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))]" inert={!!form}>
        {TABS.map(t => <TabItem key={t} href={`/${t}`} active={route.screen === t} onGo={() => goTab(t)} color={NAV_COLOR[t]}>{LABELS[t]}</TabItem>)}
      </nav>}
      {tab && !undoing && (
        // stays mounted under the full-screen form so focus can return to it.
        <Button variant="primary" square size={56} aria-label="new task" inert={!!form}
          class="fixed right-4 bottom-[calc(86px+env(safe-area-inset-bottom))] z-20 text-title" onClick={newTask}>+</Button>
      )}
      {form && <section role="dialog" aria-modal="true" aria-label="task" class="fixed inset-0 z-30 overflow-y-auto bg-bg">{form}</section>}
      <Toasts state={state} raised={!form} />
    </div>
    </HeaderSlot.Provider>
  );
}

function Toasts({ state, raised }: { state: ReturnType<typeof useStore>; raised: boolean }) {
  const toast = state.toasts[0];
  if (!toast) return null;
  return <Toast toast={toast} raised={raised} onUndo={() => void toast.undo?.()} onDismiss={() => store.dismissToast(toast.id)} />;
}
