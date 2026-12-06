import { expect, test } from "bun:test";
import { parseEnv } from "./env";

test("defaults", () => {
  expect(parseEnv({}, "/srv/sike")).toEqual({
    db: "sike.sqlite",
    port: 8090,
    host: "0.0.0.0",
    staticDir: "/srv/sike/dist",
    tz: "Europe/Madrid",
    ntfyUrl: null,
    ntfyToken: null,
  });
});

test("reads and normalizes values", () => {
  const env = parseEnv(
    { SIKE_DB: "/data/sike.sqlite", PORT: "9000", HOST: "127.0.0.1", SIKE_STATIC_DIR: "web", SIKE_TZ: "UTC", SIKE_NTFY_URL: "https://ntfy.sh/", SIKE_NTFY_TOKEN: "t" },
    "/app",
  );
  expect(env).toMatchObject({ db: "/data/sike.sqlite", port: 9000, staticDir: "/app/web", tz: "UTC", ntfyUrl: "https://ntfy.sh", ntfyToken: "t" });
});

test("rejects bad values, listing every problem", () => {
  expect(() => parseEnv({ PORT: "http", SIKE_TZ: "Mars/Olympus", SIKE_NTFY_URL: "ftp://x" })).toThrow(/PORT[\s\S]*SIKE_TZ[\s\S]*SIKE_NTFY_URL/);
});
