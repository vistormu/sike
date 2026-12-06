import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Task } from "../../shared/types";
import { Row } from "../components/Row";
import { dropIndex, groupByArea, insideBox, keyMoveIndex } from "../lib/lists";
import { areaFill } from "../lib/ui";
import { store } from "../store";
import { Header } from "./Header";
import type { ScreenProps } from "./types";

// a press on a pending row: mouse and pen drag after 4px, touch after a
// 300ms hold (moving earlier is a scroll). a drag stays inside its area card
// and is dropped only when released inside that card.
interface Press {
  id: string;
  pointerId: number;
  touch: boolean;
  orig: number;
  index: number;
  mids: number[]; // sibling midpoints at press time, the pressed row left out
  center: number;
  height: number;
  startX: number;
  startY: number;
  row: HTMLElement;
  card: HTMLElement;
  active: boolean;
  timer?: ReturnType<typeof setTimeout>;
  cleanup: () => void;
}

interface DragView { id: string; orig: number; index: number; dy: number; height: number }

const stopScroll = (e: TouchEvent) => e.preventDefault();

export function Pending({ state, selected, tap, open }: ScreenProps) {
  const groups = useMemo(() => groupByArea(state.areas, state.tasks, "pending"), [state.areas, state.tasks]);
  const press = useRef<Press | null>(null);
  const suppressClick = useRef(false);
  const [drag, setDrag] = useState<DragView | null>(null);

  // every press ends here, however it ends: release, cancel, lost capture, unmount.
  function end(commit: boolean, e?: PointerEvent) {
    const p = press.current;
    press.current = null;
    if (!p) return;
    clearTimeout(p.timer);
    p.cleanup();
    if (!p.active) return;
    suppressClick.current = true;
    setTimeout(() => { suppressClick.current = false; }, 0);
    setDrag(null);
    const inCard = e !== undefined && insideBox(p.card.getBoundingClientRect(), e.clientX, e.clientY);
    if (commit && inCard && p.index !== p.orig) void store.reorderPending(p.id, p.index);
  }
  useEffect(() => () => end(false), []);

  function activate(p: Press) {
    p.active = true;
    try { p.row.setPointerCapture(p.pointerId); } catch {}
    if (p.touch) document.addEventListener("touchmove", stopScroll, { passive: false });
    setDrag({ id: p.id, orig: p.orig, index: p.orig, dy: 0, height: p.height });
  }

  function move(e: PointerEvent) {
    const p = press.current;
    if (!p || e.pointerId !== p.pointerId) return;
    const dy = e.clientY - p.startY;
    if (!p.active) {
      const dist = Math.hypot(e.clientX - p.startX, dy);
      if (p.touch) { if (dist > 8) end(false); return; }
      if (dist <= 4) return;
      activate(p);
    }
    e.preventDefault();
    p.index = dropIndex(p.mids, p.center + dy);
    setDrag({ id: p.id, orig: p.orig, index: p.index, dy, height: p.height });
  }

  function down(e: PointerEvent, task: Task, orig: number) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    end(false);
    const row = e.currentTarget as HTMLElement;
    const item = row.parentElement!;
    const card = item.closest("section")!;
    const rect = item.getBoundingClientRect();
    const mids = [...item.parentElement!.children]
      .filter(el => el !== item)
      .map(el => { const r = el.getBoundingClientRect(); return r.top + r.height / 2; });
    const id = e.pointerId;
    const onMove = (ev: PointerEvent) => move(ev);
    const onUp = (ev: PointerEvent) => { if (ev.pointerId === id) end(true, ev); };
    const onCancel = (ev: PointerEvent) => { if (ev.pointerId === id) end(false); };
    const onLost = (ev: PointerEvent) => { if (ev.pointerId === id && press.current?.active) end(false); };
    addEventListener("pointermove", onMove);
    addEventListener("pointerup", onUp);
    addEventListener("pointercancel", onCancel);
    row.addEventListener("lostpointercapture", onLost);
    const p: Press = {
      id: task.id, pointerId: id, touch: e.pointerType === "touch", orig, index: orig, mids, row, card,
      center: rect.top + rect.height / 2, height: rect.height, startX: e.clientX, startY: e.clientY, active: false,
      cleanup: () => {
        removeEventListener("pointermove", onMove);
        removeEventListener("pointerup", onUp);
        removeEventListener("pointercancel", onCancel);
        row.removeEventListener("lostpointercapture", onLost);
        document.removeEventListener("touchmove", stopScroll);
      },
    };
    if (p.touch) p.timer = setTimeout(() => { if (press.current === p) activate(p); }, 300);
    press.current = p;
  }

  // Alt+ArrowUp / Alt+ArrowDown moves a focused row inside its card.
  async function key(e: KeyboardEvent, task: Task, index: number, length: number) {
    if (!e.altKey) return;
    const target = keyMoveIndex(index, length, e.key);
    if (target === null) return;
    e.preventDefault();
    await store.reorderPending(task.id, target);
    requestAnimationFrame(() => document.getElementById(`pending-${task.id}`)?.focus());
  }

  // where a row is drawn while another row is dragged, in pixels.
  function shift(task: Task, o: number): number {
    if (!drag) return 0;
    if (task.id === drag.id) return drag.dy;
    const j = o < drag.orig ? o : o - 1;
    const final = j < drag.index ? j : j + 1;
    return (final - o) * drag.height;
  }

  return (
    <div class="pb-24 md:pb-6">
      <Header title="Pending" />
      <div class="grid items-start gap-4 px-4 md:grid-cols-[repeat(auto-fill,minmax(280px,1fr))] md:px-6">
        {groups.map(({ area, tasks }) => {
          const moving = drag !== null && tasks.some(x => x.id === drag.id);
          return (
            <section key={area.id} aria-label={area.name} class="border-2 border-border bg-surface">
              <header class="flex h-9 items-center justify-between border-b-2 border-border px-3 text-strong" style={{ background: areaFill(area.color) }}>
                <span class="truncate">{area.name}</span>
                <span class="font-mono text-mono">{tasks.length}</span>
              </header>
              <ul>
                {tasks.map((t, i) => {
                  const dragging = drag?.id === t.id;
                  return (
                    <li key={t.id} class="relative border-t border-divider first:border-t-0"
                      style={{
                        transform: moving ? `translateY(${shift(t, i)}px)` : undefined,
                        transition: dragging ? "none" : "transform 120ms",
                        zIndex: dragging ? 10 : undefined,
                      }}>
                      <Row plate="card" id={`pending-${t.id}`} selected={selected === t.id || dragging}
                        onTap={() => { if (!suppressClick.current) tap(t.id); }}
                        onOpen={() => open(t.id)}
                        onPointerDown={e => down(e, t, i)}
                        onKeyDown={e => void key(e, t, i, tasks.length)}
                        onContextMenu={e => { if (press.current?.touch) e.preventDefault(); }}
                        style={{ touchAction: "pan-y", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}>
                        {t.name}
                      </Row>
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
        {groups.length === 0 && <p class="text-text-muted">nothing pending</p>}
      </div>
    </div>
  );
}
