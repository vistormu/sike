import { Database } from "bun:sqlite";
import { createApp } from "./app";

const db = new Database(process.env.SIKE_DB ?? "sike.sqlite");
db.exec("PRAGMA journal_mode = WAL");
const app = createApp(db, process.env.SIKE_STATIC_DIR ?? "./dist");

Bun.serve({
  hostname: process.env.HOST ?? "0.0.0.0",
  port: Number(process.env.PORT ?? 8090),
  fetch: app.fetch,
});
