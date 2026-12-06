import { emptyStore, type SyncOp, type SyncStore } from "../shared/sync";
import { TABLES } from "../shared/types";

export interface ClientState {
  records: SyncStore;
  outbox: { key: string; op: SyncOp }[];
  cursor: number;
  activeUserId: string | null;
}

export function emptyState(): ClientState {
  return { records: emptyStore(), outbox: [], cursor: 0, activeUserId: null };
}

export interface Storage {
  subscribe?(changed: () => void): () => void;
  read(): Promise<ClientState>;
  update(change: (state: ClientState) => ClientState): Promise<ClientState>;
}

export class MemoryStorage implements Storage {
  private state = emptyState();

  async read() {
    return structuredClone(this.state);
  }

  async update(change: (state: ClientState) => ClientState) {
    const next = change(structuredClone(this.state));
    this.state = structuredClone(next);
    return next;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open("sike", 1);
    request.onupgradeneeded = () => {
      for (const name of ["records", "outbox", "meta"]) {
        request.result.createObjectStore(name);
      }
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export class IndexedStorage implements Storage {
  private channel?: BroadcastChannel;

  subscribe(changed: () => void) {
    if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return () => {};
    const channel = new BroadcastChannel("sike");
    this.channel = channel;
    channel.onmessage = changed;
    return () => {
      channel.close();
      this.channel = undefined;
    };
  }

  private connection?: Promise<IDBDatabase>;

  private database() {
    return this.connection ??= openDatabase().then(db => {
      db.onversionchange = () => {
        db.close();
        this.connection = undefined;
      };
      db.onclose = () => { this.connection = undefined; };
      return db;
    }).catch(error => {
      this.connection = undefined;
      throw error;
    });
  }

  read() {
    return this.transaction();
  }

  async update(change: (state: ClientState) => ClientState) {
    const state = await this.transaction(change);
    this.channel?.postMessage(null);
    return state;
  }

  private async transaction(change?: (state: ClientState) => ClientState): Promise<ClientState> {
    const db = await this.database();
    return new Promise((resolve, reject) => {
      // Read and replace the snapshot under one IndexedDB lock, including
      // updates from other tabs. IndexedDB structured-clones the table maps.
      const tx = db.transaction(["records", "outbox", "meta"], change ? "readwrite" : "readonly");
      const records = tx.objectStore("records");
      const outbox = tx.objectStore("outbox");
      const meta = tx.objectStore("meta");
      const tables = TABLES.map(table => records.get(table));
      const queue = outbox.get("entries");
      const cursor = meta.get("cursor");
      const activeUser = meta.get("activeUserId");
      let state: ClientState;
      tx.onabort = () => reject(tx.error ?? new Error("storage transaction aborted"));
      tx.oncomplete = () => resolve(state);
      // Requests execute in order. Schedule writes synchronously inside the
      // final read callback while the transaction is still active.
      activeUser.onsuccess = () => {
        try {
          state = emptyState();
          for (const [index, table] of TABLES.entries()) {
            state.records[table] = tables[index]?.result ?? state.records[table];
          }
          state.outbox = queue.result ?? [];
          state.cursor = cursor.result ?? 0;
          state.activeUserId = activeUser.result ?? null;
          if (change) {
            state = change(state);
            for (const table of TABLES) records.put(state.records[table], table);
            outbox.put(state.outbox, "entries");
            meta.put(state.cursor, "cursor");
            meta.put(state.activeUserId, "activeUserId");
          }
        } catch (error) {
          tx.abort();
          reject(error);
        }
      };
    });
  }
}
