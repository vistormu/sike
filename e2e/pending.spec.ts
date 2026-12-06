import { expect, link, test } from "./fixtures";

const ADMIN = ["Return package", "Call the bank"];

async function order(page: import("@playwright/test").Page) {
  return page.getByRole("region", { name: "Admin" }).getByRole("button").evaluateAll(bs => bs.map(b => (b as HTMLElement).innerText.split("\n")[0]));
}

// the server's pending order inside the admin area.
function serverOrder(sike: import("./fixtures").Sike) {
  const admin = sike.json<{ id: string; name: string }[]>("area", "list", "--user", "You").find(a => a.name === "Admin")!;
  return sike.tasks().filter(t => t.kind === "pending" && t.area_id === admin.id).sort((a, b) => a.position - b.position).map(t => t.name);
}

test("pending shows one card per area with counts", async ({ app }) => {
  await link(app, "/pending").click();
  for (const area of ["Self", "Admin", "Home", "Social"]) await expect(app.getByRole("region", { name: area })).toBeVisible();
  await expect(app.getByRole("region", { name: "Admin" })).toContainText("2");
  await expect(app.getByRole("region", { name: "Work" })).toHaveCount(0);
});

test("alt+arrow reorders a row inside its card and the server follows", async ({ app, sike }) => {
  await link(app, "/pending").click();
  const before = await order(app);
  expect([...before].sort()).toEqual([...ADMIN].sort());
  const first = app.getByRole("region", { name: "Admin" }).getByRole("button", { name: before[0]! });
  await first.focus();
  await app.keyboard.press("Alt+ArrowDown");
  await expect.poll(() => order(app)).toEqual([before[1], before[0]]);
  await expect.poll(() => serverOrder(sike)).toEqual([before[1], before[0]]);
  await app.getByRole("region", { name: "Admin" }).getByRole("button", { name: before[0]! }).focus();
  await app.keyboard.press("Alt+ArrowUp");
  await expect.poll(() => order(app)).toEqual(before);
  await expect.poll(() => serverOrder(sike)).toEqual(before);
});

test("dragging a row reorders it inside its card", async ({ app, sike }) => {
  await link(app, "/pending").click();
  const before = await order(app);
  const card = app.getByRole("region", { name: "Admin" });
  const a = (await card.getByRole("button", { name: before[0]! }).boundingBox())!;
  const b = (await card.getByRole("button", { name: before[1]! }).boundingBox())!;
  await app.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await app.mouse.down();
  await app.mouse.move(a.x + a.width / 2, a.y + a.height / 2 + 10, { steps: 3 });
  await app.mouse.move(b.x + b.width / 2, b.y + b.height - 6, { steps: 8 });
  await app.mouse.up();
  await expect.poll(() => order(app)).toEqual([before[1], before[0]]);
  await expect.poll(() => serverOrder(sike)).toEqual([before[1], before[0]]);
});
