// the http server and the ntfy minute ticker (sike serve).
import { openDb } from "./db";
import { createApp } from "./app";
import type { Env } from "./env";
import { startTicker } from "./ntfy";

export function serve(env: Env, log: (msg: string) => void = console.log) {
  const db = openDb(env.db);
  const ntfy = { url: env.ntfyUrl, token: env.ntfyToken, fetch: (url: string, init: RequestInit) => fetch(url, init) };
  const app = createApp(db, { staticDir: env.staticDir, ntfy });
  const server = Bun.serve({ hostname: env.host, port: env.port, fetch: app.fetch });
  const stopTicker = env.ntfyUrl ? startTicker(db, ntfy, env.tz, log) : () => {};
  log(`sike on http://${env.host}:${server.port} (db ${env.db}, static ${env.staticDir}, tz ${env.tz})`);
  if (!env.ntfyUrl) log("SIKE_NTFY_URL is not set: notifications are off");
  return {
    server,
    stop() {
      stopTicker();
      server.stop();
      db.close();
    },
  };
}

