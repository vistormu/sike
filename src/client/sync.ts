import { applyLocal, mergeChanges, type SyncOp, type SyncResponse } from "../shared/sync";
import { emptyState, IndexedStorage, type Storage } from "./db";

type Request = (url: string, init: RequestInit) => Promise<Response>;

export class SyncEngine {
  state = emptyState();
  status: "idle" | "syncing" | "offline" = "idle";
  onError = (_message: string) => {};
  private listeners = new Set<() => void>();
  private flight?: Promise<boolean>;
  private unsubscribeStorage?: () => void;
  private again = false;
  private started?: Promise<void>;
  private timer?: ReturnType<typeof setInterval>;

  constructor(private storage: Storage = new IndexedStorage(), private request: Request = (url, init) => fetch(url, init)) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };

  private publish() {
    for (const listener of this.listeners) listener();
  }

  private trigger = () => { void this.syncNow(); };
  private visible = () => { if (!document.hidden) this.trigger(); };

  boot() {
    return this.started ??= this.start().catch(error => {
      this.started = undefined;
      throw error;
    });
  }

  private async start() {
    this.unsubscribeStorage = this.storage.subscribe?.(() => {
      void this.refresh().catch(error => this.onError(String(error)));
    });
    try {
      await this.refresh();
    } catch (error) {
      this.unsubscribeStorage?.();
      throw error;
    }
    if (typeof window !== "undefined") {
      void navigator.storage?.persist?.().catch(() => {});
      window.addEventListener("online", this.trigger);
      document.addEventListener("visibilitychange", this.visible);
      this.timer = setInterval(this.visible, 60_000);
    }
    this.trigger();
  }

  private async refresh() {
    this.state = await this.storage.read();
    this.publish();
  }

  stop() {
    this.unsubscribeStorage?.();
    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.trigger);
      document.removeEventListener("visibilitychange", this.visible);
    }
    clearInterval(this.timer);
    this.started = undefined;
  }

  async selectUser(activeUserId: string | null) {
    this.state = await this.storage.update(state => ({ ...state, activeUserId }));
    this.publish();
  }

  async mutate(ops: SyncOp[]) {
    if (!ops.length) return;
    this.state = await this.storage.update(state => ({
      ...state,
      records: applyLocal(state.records, ops),
      outbox: [...state.outbox, ...ops.map(op => ({ key: crypto.randomUUID(), op }))],
    }));
    this.publish();
    this.trigger();
  }

  syncNow(): Promise<boolean> {
    if (this.flight) {
      this.again = true;
      return this.flight;
    }
    this.flight = Promise.resolve().then(async () => {
      try {
        this.status = "syncing";
        this.publish();
        let accepted = true;
        do {
          this.again = false;
          // Serialize uploads from tabs sharing this outbox. Local edits remain writable.
          const ok = typeof navigator !== "undefined" && navigator.locks
            ? await navigator.locks.request("sike-sync", () => this.exchange())
            : await this.exchange();
          if (!ok) accepted = false;
        } while (this.again);
        this.status = "idle";
        return accepted;
      } catch {
        this.status = "offline";
        return false;
      } finally {
        this.flight = undefined;
        this.publish();
      }
    });
    return this.flight;
  }

  private async exchange() {
    const { cursor, outbox } = await this.storage.read();
    const res = await this.post("/api/sync", { since: cursor, ops: outbox.map(entry => entry.op) });
    const data: SyncResponse = await res.json();
    if (!Number.isSafeInteger(data.rev) || data.rev < 0) throw new Error("invalid sync revision");
    const sent = new Set(outbox.map(entry => entry.key));
    this.state = await this.storage.update(state => {
      const remaining = state.outbox.filter(entry => !sent.has(entry.key));
      return {
        ...state, cursor: data.rev, outbox: remaining,
        records: mergeChanges(state.records, data, remaining.map(entry => entry.op)),
      };
    });
    this.publish();
    if (data.rejected.length) this.onError([...new Set(data.rejected.map(op => op.reason))].join(". "));
    return data.rejected.length === 0;
  }

  private async post(url: string, body: unknown) {
    const res = await this.request(url, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body), signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) {
      const detail = await res.json().catch(() => null);
      throw new Error(detail?.error ?? `request failed (${res.status})`);
    }
    return res;
  }

  async sendTestNotification(userId: string) {
    if (!await this.syncNow()) throw new Error("could not sync settings before sending the test notification");
    await this.post("/api/notify/test", { user_id: userId });
  }
}
