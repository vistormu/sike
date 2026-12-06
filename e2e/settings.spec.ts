import { expect, link, test } from "./fixtures";

const areas = (sike: import("./fixtures").Sike) => sike.json<{ id: string; name: string; color: string }[]>("area", "list", "--user", "You");

test.beforeEach(async ({ app }) => {
  await link(app, "/settings").click();
  await expect(app.getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("name and emoji save immediately on blur", async ({ app, sike }) => {
  await app.getByLabel("Name", { exact: true }).fill("Yuki");
  await app.getByLabel("Emoji").fill("🐙");
  await app.getByLabel("ntfy topic").fill("yuki-topic");
  await app.getByLabel("ntfy topic").blur();
  await expect.poll(() => sike.json<{ name: string; emoji: string; ntfy_topic: string }[]>("user", "list").find(u => u.name === "Yuki")).toMatchObject({ emoji: "🐙", ntfy_topic: "yuki-topic" });
  await expect(app.getByRole("button", { name: /Save/ })).toHaveCount(0);
});

test("renaming an area saves on enter", async ({ app, sike }) => {
  const input = app.getByLabel("Area name").nth(1);
  await expect(input).toHaveValue("Work");
  await input.fill("Job");
  await input.press("Enter");
  await expect.poll(() => areas(sike).map(a => a.name)).toContain("Job");
});

test("the swatch opens a 12-color palette and picking one saves", async ({ app, sike }) => {
  await app.getByRole("button", { name: "Self color" }).click();
  const colors = app.locator("button[aria-pressed]");
  await expect(colors).toHaveCount(12);
  await app.getByRole("button", { name: "aqua", exact: true }).click();
  await expect(app.getByRole("button", { name: "aqua", exact: true })).toHaveCount(0);
  await expect.poll(() => areas(sike).find(a => a.name === "Self")?.color).toBe("aqua");
});

test("+ Add area appends an area and an empty one can be deleted", async ({ app, sike }) => {
  await app.getByRole("button", { name: "+ Add area" }).click();
  await expect(app.getByLabel("Area name")).toHaveCount(8);
  await expect.poll(() => areas(sike).map(a => a.name)).toContain("New area");
  await app.getByRole("button", { name: "delete New area" }).click();
  await expect(app.getByLabel("Area name")).toHaveCount(7);
  await expect.poll(() => areas(sike).map(a => a.name)).not.toContain("New area");
});

test("an area with tasks cannot be deleted and shows an error toast", async ({ app, sike }) => {
  await app.getByRole("button", { name: "delete Admin" }).click();
  await expect(app.getByRole("alert")).toBeVisible();
  await expect(app.getByLabel("Area name")).toHaveCount(7);
  expect(areas(sike).map(a => a.name)).toContain("Admin");
});

test("send test is off without a topic", async ({ app }) => {
  await app.getByLabel("ntfy topic").fill("");
  await app.getByLabel("ntfy topic").blur();
  await expect(app.getByRole("button", { name: "Send test" })).toBeDisabled();
});
