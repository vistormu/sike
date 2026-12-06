import { resolve } from "node:path";
import { isTimeZone } from "../shared/time";
import { DEFAULT_TZ } from "../shared/types";

export interface Env {
  db: string;
  port: number;
  host: string;
  staticDir: string; // absolute
  tz: string;
  ntfyUrl: string | null; // no trailing slash
  ntfyToken: string | null;
}

// reads and validates server env vars; throws one error listing every problem.
export function parseEnv(source: Record<string, string | undefined>, cwd = process.cwd()): Env {
  const get = (key: string) => {
    const v = source[key]?.trim();
    return v ? v : undefined;
  };
  const errors: string[] = [];
  const port = Number(get("PORT") ?? "8090");
  if (!Number.isInteger(port) || port < 0 || port > 65535) errors.push(`PORT must be 0..65535 (got ${get("PORT")})`);
  const tz = get("SIKE_TZ") ?? DEFAULT_TZ;
  if (!isTimeZone(tz)) errors.push(`SIKE_TZ is not a known time zone (got ${tz})`);
  let ntfyUrl = get("SIKE_NTFY_URL") ?? null;
  if (ntfyUrl !== null) {
    try {
      const u = new URL(ntfyUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
      ntfyUrl = ntfyUrl.replace(/\/+$/, "");
    } catch {
      errors.push(`SIKE_NTFY_URL must be an http(s) url (got ${ntfyUrl})`);
    }
  }
  if (errors.length) throw new Error(`invalid environment:\n  ${errors.join("\n  ")}`);
  return {
    db: get("SIKE_DB") ?? "sike.sqlite",
    port,
    host: get("HOST") ?? "0.0.0.0",
    staticDir: resolve(cwd, get("SIKE_STATIC_DIR") ?? "./dist"),
    tz,
    ntfyUrl,
    ntfyToken: get("SIKE_NTFY_TOKEN") ?? null,
  };
}
