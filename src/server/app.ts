import type { Database } from "bun:sqlite";
import { Hono } from "hono";
import { serveStatic } from "hono/bun";

export function createApp(db: Database, staticDir: string) {
  const app = new Hono();
  app.get("/healthz", (c) => {
    db.query("SELECT 1").get();
    return c.text("ok");
  });
  app.use("/*", serveStatic({ root: staticDir }));
  return app;
}
