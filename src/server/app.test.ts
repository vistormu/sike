import { Database } from "bun:sqlite";
import { expect, test } from "bun:test";
import fc from "fast-check";
import { createApp } from "./app";

test("health probe checks sqlite", async () => {
  using db = new Database(":memory:");
  const response = await createApp(db, ".").request("/healthz");
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("ok");
});

test("sqlite preserves bound integer values", () => {
  using db = new Database(":memory:");
  const query = db.query<{ value: number }, [number]>("SELECT ? AS value");
  fc.assert(fc.property(fc.integer(), (value) => query.get(value)?.value === value));
});
