import { expect, isPhone, link, test } from "./fixtures";

const hourLabel = (page: import("@playwright/test").Page, h: string) => page.getByText(h, { exact: true });

test("week shows blocks, chips and the default 07-22 hour range", async ({ app, sike }) => {
  await link(app, "/week").click();
  await expect(app.getByRole("button", { name: /^Morning routine/ })).not.toHaveCount(0);
  await expect(hourLabel(app, "07:00")).toBeVisible();
  await expect(hourLabel(app, "21:00")).toBeVisible();
  await expect(hourLabel(app, "06:00")).toHaveCount(0);
  await expect(hourLabel(app, "22:00")).toHaveCount(0);
  // today's untimed chips sit under the day head.
  await expect(app.getByRole("button", { name: /Ana's birthday/ })).toBeVisible();
  await expect(app.getByRole("button", { name: /Report/ })).toBeVisible();
  void sike;
});

test("hour range grows to fit an early and a late task", async ({ page, empty }) => {
  empty.op("task", "add", "--user", "You", "--area", "Self", "--name", "Sunrise", "--kind", "weekly", "--days", "mon", "--start", "05:00", "--end", "06:00");
  empty.op("task", "add", "--user", "You", "--area", "Self", "--name", "Night", "--kind", "weekly", "--days", "mon", "--start", "22:30", "--end", "23:30");
  await page.goto(empty.url);
  await page.getByRole("button", { name: /You/ }).click();
  await expect(hourLabel(page, "05:00")).toBeVisible();
  await expect(hourLabel(page, "23:00")).toBeVisible();
});

test("desktop shows seven days, phone one day with a day picker", async ({ app }) => {
  if (!isPhone(app)) {
    await expect(app.getByRole("button", { name: /^Morning routine/ })).toHaveCount(7);
    await expect(app.getByRole("button", { name: /^Work/ })).toHaveCount(5);
    return;
  }
  await expect(app.getByRole("button", { name: /^Morning routine/ })).toHaveCount(1);
  // the seven day heads are the only pressed-state buttons, monday first.
  const heads = app.locator("button[aria-pressed]");
  await expect(heads).toHaveCount(7);
  for (let i = 0; i < 7; i++) {
    await heads.nth(i).click();
    await expect(heads.nth(i)).toHaveAttribute("aria-pressed", "true");
    const weekend = i >= 5;
    await expect(app.getByRole("button", { name: /^Work/ })).toHaveCount(weekend ? 0 : 1);
    await expect(app.getByRole("button", { name: /^Free time/ })).toHaveCount(weekend ? 1 : 0);
  }
});
