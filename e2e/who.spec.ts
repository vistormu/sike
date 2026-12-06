import { expect, link, test } from "./fixtures";

test("who are you lists people and remembers the pick", async ({ page, sike }) => {
  await page.goto(sike.url);
  await expect(page.getByRole("heading", { name: "Who are you" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Ana/ })).toBeVisible();
  await page.getByRole("button", { name: /You/ }).click();
  await expect(link(page, "/week")).toBeVisible();
  await page.reload();
  await expect(link(page, "/week")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Who are you" })).toHaveCount(0);
});

test("add person saves to the server", async ({ page, empty }) => {
  await page.goto(empty.url);
  await page.getByRole("button", { name: "+ Add person" }).click();
  await expect(page.getByRole("heading", { name: "Add person" })).toBeVisible();
  await page.getByLabel("Name").fill("Cleo");
  await page.getByLabel("Emoji").fill("🐙");
  await page.getByLabel("ntfy topic").fill("cleo-topic");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(link(page, "/week")).toBeVisible();
  await expect.poll(() => empty.json<{ name: string; emoji: string; ntfy_topic: string }[]>("user", "list").find(u => u.name === "Cleo")).toMatchObject({ emoji: "🐙", ntfy_topic: "cleo-topic" });
  // a new person gets the default areas.
  expect(empty.json<unknown[]>("area", "list", "--user", "Cleo")).toHaveLength(7);
});

test("switch person from settings returns to who are you", async ({ app }) => {
  await link(app, "/settings").click();
  await app.getByRole("button", { name: "Switch person" }).click();
  await expect(app.getByRole("heading", { name: "Who are you" })).toBeVisible();
});
