import { useState } from "preact/hooks";
import { Button } from "../components/Button";
import { Field, TextInput } from "../components/Field";
import { Row } from "../components/Row";
import { store } from "../store";
import { Header } from "./Header";
import type { Snapshot } from "./types";

// pick the person on this device. no passwords (decisions/0002).
export function Who({ state, add, go, done }: {
  state: Snapshot; add: boolean; go: (add: boolean) => void; done: () => void;
}) {
  if (add || state.users.length === 0) return <AddPerson cancel={state.users.length ? () => go(false) : null} done={done} />;
  return (
    <div class="mx-auto flex max-w-md flex-col">
      <Header title="Who are you" />
      <ul class="flex flex-col px-4 md:px-6">
        {state.users.map(u => (
          <li key={u.id} class="border-t border-divider first:border-t-0">
            <Row selected={u.id === state.activeUserId} lead={<span class="w-6 text-center">{u.emoji}</span>}
              onTap={async () => { await store.selectUser(u.id); done(); }}>
              {u.name}
            </Row>
          </li>
        ))}
      </ul>
      <div class="px-4 pt-4 md:px-6">
        <Button onClick={() => go(true)}>+ Add person</Button>
      </div>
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
      <div class="flex flex-col gap-3 px-4 md:px-6">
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
