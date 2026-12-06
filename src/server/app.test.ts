import type { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { openDb } from "./db";
import type { Ntfy } from "./ntfy";
import * as svc from "./services";

let db: Database;
let parent: string;
let dir: string;
let calls: { url: string; init: RequestInit }[];
let ntfy: Ntfy;

beforeEach(() => {
  db = openDb(":memory:");
  // an isolated parent holds the static root and a sibling secret
  parent = mkdtempSync(join(tmpdir(), "sike-app-"));
  dir = join(parent, "dist");
  mkdirSync(join(dir, "assets"), { recursive: true });
  mkdirSync(join(dir, "icons"));
  writeFileSync(join(dir, "index.html"), "<!doctype html><div id=app></div>");
  writeFileSync(join(dir, "assets", "app.js"), "console.log(1)");
  writeFileSync(join(dir, "icons", "logo.svg"), "<svg xmlns='http://www.w3.org/2000/svg'/>");
  writeFileSync(join(parent, "secret.txt"), "nope");
  symlinkSync(join(parent, "secret.txt"), join(dir, "assets", "leak.txt"));
  symlinkSync(parent, join(dir, "up"));
  calls = [];
  ntfy = {
    url: "https://ntfy.test",
    token: "tok",
    fetch: async (url, init) => {
      calls.push({ url, init });
      return new Response("ok");
    },
  };
});
afterEach(() => {
  db.close();
  rmSync(parent, { recursive: true, force: true });
});

const app = () => createApp(db, { staticDir: dir, ntfy });
const post = (path: string, body: unknown) =>
  app().request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("health probe checks sqlite", async () => {
  const ok = await app().request("/healthz");
  expect(ok.status).toBe(200);
  expect(await ok.text()).toBe("ok");
  db.close();
  const down = await app().request("/healthz");
  expect(down.status).toBe(503);
  db = openDb(":memory:");
});

describe("POST /api/sync", () => {
  test("applies ops and returns rev, changes and rejected", async () => {
    const res = await post("/api/sync", {
      since: 0,
      ops: [
        { op: "put", table: "users", id: "u1", fields: { name: "Ana" } },
        { op: "del", table: "areas", id: "missing" },
        { op: "put", table: "areas", id: "a1", fields: { user_id: "nobody", name: "X" } },
      ],
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { rev: number; changes: { users: unknown[] }; rejected: { index: number }[]; reset?: boolean };
    expect(body.rev).toBe(1);
    expect(body.changes.users).toHaveLength(1);
    expect(body.rejected.map((r) => r.index)).toEqual([2]);
    expect(body.reset).toBeUndefined();
  });

  test("a malformed op is rejected alone", async () => {
    const res = await post("/api/sync", { since: 0, ops: [{ op: "zap" }, { op: "put", table: "users", id: "u1", fields: { name: "Ana" } }] });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { changes: { users: unknown[] }; rejected: { index: number }[] };
    expect(body.rejected.map((r) => r.index)).toEqual([0]);
    expect(body.changes.users).toHaveLength(1);
  });

  test("resets when since is ahead of the server", async () => {
    const body = (await (await post("/api/sync", { since: 7, ops: [] })).json()) as { reset?: boolean };
    expect(body.reset).toBe(true);
  });

  test("refuses malformed bodies", async () => {
    expect((await post("/api/sync", { since: "x" })).status).toBe(400);
    expect((await app().request("/api/sync", { method: "POST", body: "{" })).status).toBe(400);
  });
});

describe("POST /api/notify/test", () => {
  test("sends to the user's topic with the bearer token", async () => {
    const u = svc.addUser(db, { name: "Ana", ntfy_topic: "ana" });
    const res = await post("/api/notify/test", { user_id: u.id });
    expect(res.status).toBe(200);
    expect(calls[0]?.url).toBe("https://ntfy.test");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ topic: "ana", title: "sike", message: "sike test for Ana" });
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  test("reports missing users and topics", async () => {
    const u = svc.addUser(db, { name: "Ana" });
    expect((await post("/api/notify/test", { user_id: "x" })).status).toBe(404);
    expect((await post("/api/notify/test", {})).status).toBe(400);
    expect((await post("/api/notify/test", { user_id: u.id })).status).toBe(502);
  });
});

describe("static and spa fallback", () => {
  test("serves files from the absolute static root", async () => {
    const res = await app().request("/assets/app.js");
    expect(res.status).toBe(200);
    expect(await res.text()).toBe("console.log(1)");
  });

  test("serves the dashboard logo as svg", async () => {
    const res = await app().request("/icons/logo.svg");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toStartWith("image/svg+xml");
  });

  test("a missing file with an extension is 404, not the spa shell", async () => {
    for (const path of ["/assets/missing.js", "/icons/nope.svg", "/favicon.ico"]) {
      expect((await app().request(path)).status).toBe(404);
    }
  });

  test("symlinks out of the static root are never followed", async () => {
    for (const path of ["/assets/leak.txt", "/up/secret.txt"]) {
      const res = await app().request(path);
      expect(res.status).toBe(404);
      expect(await res.text()).not.toBe("nope");
    }
  });

  test("falls back to index.html for app routes", async () => {
    for (const path of ["/", "/week", "/settings/areas", "/assets"]) {
      const res = await app().request(path);
      expect(res.status).toBe(200);
      expect(await res.text()).toContain("id=app");
    }
  });

  test("never leaves the static root", async () => {
    for (const path of ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt"]) {
      expect(await (await app().request(path)).text()).not.toBe("nope");
    }
  });

  test("unknown /api routes are 404, not the spa", async () => {
    expect((await app().request("/api/nope")).status).toBe(404);
    expect((await post("/api/nope", {})).status).toBe(404);
  });
});
