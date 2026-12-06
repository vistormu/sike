import { useState } from "preact/hooks";
import { AREA_COLORS, type Area, type User } from "../../shared/types";
import { Button } from "../components/Button";
import { Field, TextInput } from "../components/Field";
import { GroupHeader } from "../components/GroupHeader";
import { POPOVER, usePopover } from "../components/popover";
import { Swatch } from "../components/Swatch";
import { cx } from "../lib/ui";
import { store } from "../store";
import { Header } from "./Header";
import type { Snapshot } from "./types";

// a text field that saves when it loses focus (or on Enter). while focused it
// keeps its own draft, so a sync or rerender never overwrites typing. a
// refused save snaps back to the stored value.
function SavedInput({ value, save, label, mono }: {
  value: string; save: (value: string) => Promise<unknown>; label: string; mono?: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <TextInput aria-label={label} value={draft ?? value} class={mono ? "font-mono" : undefined}
      onFocus={() => setDraft(value)}
      onInput={e => setDraft(e.currentTarget.value)}
      onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }}
      onBlur={async () => {
        if (draft !== null && draft !== value) await save(draft);
        setDraft(null);
      }} />
  );
}

function AreaRow({ area }: { area: Area }) {
  const { open, setOpen, ref } = usePopover();
  return (
    <li class="flex items-center gap-2">
      <div ref={ref} class="relative">
        <Swatch color={area.color} size={48} label={`${area.name} color`} onClick={() => setOpen(!open)} />
        {open && (
          <div class={cx(POPOVER, "grid w-max grid-cols-4 gap-2 p-2")}>
            {AREA_COLORS.map(color => (
              <button key={color} type="button" aria-label={color} aria-pressed={color === area.color}
                onClick={() => { setOpen(false); void store.updateArea(area.id, { color }); }}
                class={cx("size-10 border-2", color === area.color ? "border-border outline-2 outline-offset-2 outline-border" : "border-border")}
                style={{ background: `var(--task-${color})` }} />
            ))}
          </div>
        )}
      </div>
      <div class="min-w-0 flex-1">
        <SavedInput label="Area name" value={area.name} save={name => store.updateArea(area.id, { name: name.trim() })} />
      </div>
      <Button square size={48} aria-label={`delete ${area.name}`} onClick={() => void store.deleteArea(area.id)}>✕</Button>
    </li>
  );
}

export function Settings({ state, user, leave }: { state: Snapshot; user: User; leave: () => void }) {
  const [sending, setSending] = useState(false);
  return (
    <div class="pb-24 md:pb-6">
      <Header title="Settings" />
      <div class="flex max-w-xl flex-col gap-6 px-4 md:px-6">
        <section class="flex flex-col gap-3">
          <div class="grid grid-cols-[1fr_96px] gap-2">
            <Field label="Name"><SavedInput label="Name" value={user.name} save={name => store.updateUser({ name: name.trim() })} /></Field>
            <Field label="Emoji"><SavedInput label="Emoji" value={user.emoji} save={emoji => store.updateUser({ emoji: emoji.trim() })} /></Field>
          </div>
          <div class="flex items-end gap-2">
            <Field label="ntfy topic" class="flex-1">
              <SavedInput label="ntfy topic" mono value={user.ntfy_topic} save={topic => store.updateUser({ ntfy_topic: topic.trim() })} />
            </Field>
            <Button size={48} disabled={sending || !user.ntfy_topic}
              onClick={async () => { setSending(true); await store.sendTestNotification(); setSending(false); }}>
              Send test
            </Button>
          </div>
        </section>

        <section class="flex flex-col gap-2">
          <GroupHeader label="Areas" count={state.areas.length} />
          <ul class="flex flex-col gap-2">
            {state.areas.map(a => <AreaRow key={a.id} area={a} />)}
          </ul>
          <Button class="self-start" onClick={() => void store.createArea({ name: "New area" })}>+ Add area</Button>
        </section>

        <section>
          <Button onClick={async () => { await store.selectUser(null); leave(); }}>Switch person</Button>
        </section>
      </div>
    </div>
  );
}
