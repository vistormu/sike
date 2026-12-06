import { useState } from "preact/hooks";
import { Button } from "../components/Button";
import { Field, TextInput } from "../components/Field";
import type { AreaColor } from "../../shared/types";
import { areaFill } from "../lib/ui";
import { store } from "../store";
import { Header } from "./Header";
import type { Snapshot } from "./types";

// pick the person on this device. no passwords (decisions/0002).
const COLORS: AreaColor[] = ["apricot", "sky", "mint", "pink", "lavender", "lime", "aqua", "coral"];

export function Who({ state, add, go, done }: {
  state: Snapshot; add: boolean; go: (add: boolean) => void; done: () => void;
}) {
  if (add || state.users.length === 0) return <AddPerson cancel={state.users.length ? () => go(false) : null} done={done} />;
  return (
    <div class="flex min-h-dvh flex-col items-center justify-center gap-6 px-6 py-8">
      <div class="flex flex-col items-center gap-6">
        <span class="text-title">sike</span>
        <h1 class="text-center text-display">Who are you?</h1>
      </div>
      <ul class="flex w-full max-w-[456px] flex-wrap justify-center gap-4">
        {state.users.map((u, i) => (
          <li key={u.id} class="w-[calc(50%-8px)] md:w-[220px]">
            <button type="button" onClick={async () => { await store.selectUser(u.id); done(); }}
              class="flex h-[122px] w-full items-end gap-2 border-2 border-border p-4 text-left text-title md:h-[164px]"
              style={{ background: u.id === state.activeUserId ? "var(--color-accent)" : areaFill(COLORS[i % COLORS.length]) }}>
              <span>{u.emoji}</span>
              <span class="min-w-0 truncate">{u.name}</span>
            </button>
          </li>
        ))}
      </ul>
      <Button onClick={() => go(true)}>+ Add person</Button>
    </div>
  );
}

function AddPerson({ cancel, done }: { cancel: (() => void) | null; done: () => void }) {
  const [name, setName] = useState("");
  const [emoji, setEmoji] = useState("🙂");
  const [topic, setTopic] = useState("");
  return (
    <form class="mx-auto flex max-w-md flex-col"
      onSubmit={async e => {
        e.preventDefault();
        const id = await store.createUser({ name: name.trim(), emoji: emoji.trim(), ntfy_topic: topic.trim() });
        if (id) done();
      }}>
      <Header title="Add person" />
      <div class="flex flex-col gap-3 px-4 md:px-8">
        <div class="grid grid-cols-[1fr_96px] gap-2">
          <Field label="Name"><TextInput value={name} onInput={e => setName(e.currentTarget.value)} autoFocus maxLength={60} /></Field>
          <Field label="Emoji"><TextInput value={emoji} onInput={e => setEmoji(e.currentTarget.value)} /></Field>
        </div>
        <Field label="ntfy topic"><TextInput value={topic} onInput={e => setTopic(e.currentTarget.value)} class="font-mono" /></Field>
        <div class="flex gap-2 pt-2">
          <Button type="submit" variant="primary">Save</Button>
          {cancel && <Button variant="ghost" onClick={cancel}>Cancel</Button>}
        </div>
      </div>
    </form>
  );
}
