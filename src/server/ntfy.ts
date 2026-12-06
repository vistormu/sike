// ntfy delivery: the minute ticker and the test notification.
import type { Database } from "bun:sqlite";
import { type Due, dueNotifications } from "../shared/occurrences";
import type { User } from "../shared/types";
import { liveData } from "./db";

export const WINDOW_MS = 10 * 60_000;
export const KEEP_MS = 24 * 60 * 60_000;
export const TIMEOUT_MS = 10_000; // per ntfy request
export const LEASE_MS = 5 * 60_000; // a claim from a crashed ticker expires

export interface Ntfy {
  url: string | null;
  token: string | null;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  timeoutMs?: number;
  clock?: () => number; // real time, for claim leases
}

export interface TickResult {
  due: (Due & { topic: string })[]; // due and not yet sent
  sent: string[]; // keys delivered and recorded
  failed: string[];
}

async function post(ntfy: Ntfy, topic: string, message: string, title = "sike"): Promise<boolean> {
  if (!ntfy.url) return false;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (ntfy.token) headers.Authorization = `Bearer ${ntfy.token}`;
  try {
    const res = await ntfy.fetch(ntfy.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ topic, title, message }),
      signal: AbortSignal.timeout(ntfy.timeoutMs ?? TIMEOUT_MS),
    });
    return res.ok;
  } catch {
    return false;
  }
}

// sends what fell due in the last 10 minutes and is not in notifications_sent.
// keys are claimed in an immediate transaction first, so a server ticker and a
// cli tick on other connections never both send one. a key is recorded as
// sent only after a 2xx; a failed one is released to retry. rows older than a
// day are pruned.
export async function tick(db: Database, ntfy: Ntfy, tz: string, now: number, dryRun = false): Promise<TickResult> {
  const data = liveData(db);
  const topics = new Map(data.users.filter((u) => u.ntfy_topic).map((u) => [u.id, u.ntfy_topic]));
  const seen = db.query<{ key: string }, [string]>("SELECT key FROM notifications_sent WHERE key = ?");
  const due = dueNotifications(data, now - WINDOW_MS, now, tz)
    .filter((d) => topics.has(d.user_id) && !seen.get(d.key))
    .map((d) => ({ ...d, topic: topics.get(d.user_id) ?? "" }));
  const result: TickResult = { due, sent: [], failed: [] };
  if (dryRun) return result;
  const real = (ntfy.clock ?? Date.now)();
  const claimed = new Set(claim(db, due.map((d) => d.key), real));
  const record = db.query("INSERT OR IGNORE INTO notifications_sent (key, sent_at) VALUES (?, ?)");
  const release = db.query("DELETE FROM notifications_claimed WHERE key = ?");
  for (const d of due) {
    if (!claimed.has(d.key)) continue; // sent or in flight elsewhere
    if (await post(ntfy, d.topic, d.message)) {
      db.transaction(() => {
        record.run(d.key, now);
        release.run(d.key);
      })();
      result.sent.push(d.key);
    } else {
      release.run(d.key);
      result.failed.push(d.key);
    }
  }
  db.query("DELETE FROM notifications_sent WHERE sent_at < ?").run(now - KEEP_MS);
  return result;
}

function claim(db: Database, keys: string[], real: number): string[] {
  return db
    .transaction(() => {
      db.query("DELETE FROM notifications_claimed WHERE claimed_at < ?").run(real - LEASE_MS);
      const sent = db.query<{ key: string }, [string]>("SELECT key FROM notifications_sent WHERE key = ?");
      const take = db.query("INSERT OR IGNORE INTO notifications_claimed (key, claimed_at) VALUES (?, ?)");
      return keys.filter((k) => !sent.get(k) && take.run(k, real).changes === 1);
    })
    .immediate();
}

export async function sendTest(ntfy: Ntfy, user: User): Promise<string | null> {
  if (!ntfy.url) return "SIKE_NTFY_URL is not set";
  if (!user.ntfy_topic) return "the user has no ntfy topic";
  return (await post(ntfy, user.ntfy_topic, `sike test for ${user.name}`)) ? null : "ntfy did not accept the message";
}

// runs tick at the start of every minute until stopped.
export function startTicker(db: Database, ntfy: Ntfy, tz: string, log: (msg: string) => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const schedule = () => {
    if (stopped) return;
    timer = setTimeout(run, 60_000 - (Date.now() % 60_000) + 50);
  };
  const run = async () => {
    try {
      const r = await tick(db, ntfy, tz, Date.now());
      if (r.failed.length) log(`ntfy: ${r.failed.length} failed, will retry`);
    } catch (e) {
      log(`ntfy: tick failed: ${e instanceof Error ? e.message : String(e)}`);
    }
    schedule();
  };
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
