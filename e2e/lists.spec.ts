import { expect, link, test } from "./fixtures";

test("upcoming groups dated tasks and collapses the past", async ({ app }) => {
  await link(app, "/upcoming").click();
  await expect(app.getByRole("heading", { name: "Upcoming" })).toBeVisible();
  for (const name of ["Dentist", "Taxes", "Renew passport", "Trip to Lisbon", "Mom's birthday"]) {
    await expect(app.getByRole("button", { name: new RegExp(name) })).toBeVisible();
  }
  await expect(app.getByRole("button", { name: /Old receipt/ })).toHaveCount(0);
  const past = app.getByRole("button", { name: /Past/ });
  await expect(past).toContainText("3");
  await past.click();
  await expect(app.getByRole("button", { name: /Old receipt/ })).toBeVisible();
  await past.click();
  await expect(app.getByRole("button", { name: /Old receipt/ })).toHaveCount(0);
});

test("someday groups wishes in tiles by area", async ({ app }) => {
  await link(app, "/someday").click();
  await expect(app.getByRole("heading", { name: "Someday" })).toBeVisible();
  for (const name of ["Learn piano", "Visit Lisbon", "Build a desk"]) {
    await expect(app.getByRole("button", { name })).toBeVisible();
  }
  await expect(app.getByText("Fun", { exact: true })).toBeVisible();
});

test("empty lists show one muted line", async ({ page, empty }) => {
  await page.goto(empty.url);
  await page.getByRole("button", { name: /You/ }).click();
  await link(page, "/pending").click();
  await expect(page.getByText("nothing pending")).toBeVisible();
  await link(page, "/someday").click();
  await expect(page.getByText("no wishes")).toBeVisible();
});
