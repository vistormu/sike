// http app: health, sync, ntfy test, and the static spa with fallback.
import type { Database } from "bun:sqlite";
import { realpath, stat } from "node:fs/promises";
import { resolve, sep } from "node:path";
import { Hono } from "hono";
import { getRow } from "./db";
import { type Ntfy, sendTest } from "./ntfy";
import { parseSyncRequest, sync } from "./sync";

export interface AppOptions {
  staticDir: string; // absolute
  ntfy: Ntfy;
}

export function createApp(db: Database, opts: AppOptions) {
  const app = new Hono();
  const root = resolve(opts.staticDir);

  app.get("/healthz", (c) => {
    try {
      db.query("SELECT value FROM meta WHERE key = 'rev'").get();
      return c.text("ok");
    } catch {
      return c.text("sqlite unavailable", 503);
    }
  });

  app.post("/api/sync", async (c) => {
    const body = await c.req.json().catch(() => null);
    const req = parseSyncRequest(body);
    if (typeof req === "string") return c.json({ error: req }, 400);
    return c.json(sync(db, req));
  });

  app.post("/api/notify/test", async (c) => {
    const body = (await c.req.json().catch(() => null)) as { user_id?: unknown } | null;
    if (typeof body?.user_id !== "string") return c.json({ error: "user_id is required" }, 400);
    const user = getRow(db, "users", body.user_id);
    if (!user || user.deleted) return c.json({ error: "no such user" }, 404);
    const error = await sendTest(opts.ntfy, user);
    return error ? c.json({ error }, 502) : c.json({ ok: true });
  });

  app.all("/api/*", (c) => c.json({ error: "not found" }, 404));

  // files resolve symlinks before the containment check, so nothing outside
  // the static root is served. a missing path with a file extension is a 404,
  // not the spa shell; other paths fall back to index.html.
  const contained = async (path: string): Promise<string | null> => {
    const [realRoot, real] = await Promise.all([realpath(root).catch(() => null), realpath(path).catch(() => null)]);
    if (!realRoot || !real || !real.startsWith(realRoot + sep)) return null;
    return (await stat(real).catch(() => null))?.isFile() ? real : null;
  };

  app.on(["GET", "HEAD"], "/*", async (c) => {
    let path: string;
    try {
      path = decodeURIComponent(new URL(c.req.url).pathname);
    } catch {
      return c.text("bad path", 400);
    }
    const target = resolve(root, `.${path}`);
    if (target.startsWith(root + sep) && !path.endsWith("/")) {
      const file = await contained(target);
      if (file) return new Response(Bun.file(file));
    }
    if (/\.[^/]+$/.test(path)) return c.text("not found", 404);
    const index = await contained(resolve(root, "index.html"));
    if (index) return new Response(Bun.file(index), { headers: { "Cache-Control": "no-cache" } });
    return c.text("not found", 404);
  });

  return app;
}
