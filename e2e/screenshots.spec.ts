import { join } from "node:path";
import { expect, isPhone, link, taskForm, test } from "./fixtures";

// live screenshots of the seven core screens for the figma comparison
// (docs/design/figma.md, laws/multi-agent/0008). chromium only; the dir is an ignored cache.
const DIR = process.env.SIKE_SHOTS ?? join(process.cwd(), ".cache/screenshots");

test.skip(({ browserName }) => browserName !== "chromium", "screenshots come from chromium");

test("capture the seven core screens", async ({ page, sike }) => {
  const size = isPhone(page) ? "phone" : "desktop";
  // the app scrolls inside <main>, so a tall screen is shot by growing the viewport
  // to its full scrollable extent (then restoring it).
  const shot = async (name: string) => {
    const base = page.viewportSize()!;
    const extra = await page.evaluate(() => {
      const main = document.querySelector("main");
      return main ? Math.max(0, main.scrollHeight - main.clientHeight) : 0;
    });
    if (extra > 0) await page.setViewportSize({ width: base.width, height: base.height + extra });
    await page.screenshot({ path: join(DIR, `${name}-${size}.png`), fullPage: true });
    if (extra > 0) await page.setViewportSize(base);
  };

  await page.goto(sike.url);
  await expect(page.getByRole("heading", { name: "Who are you" })).toBeVisible();
  await shot("who");

  await page.getByRole("button", { name: /You/ }).click();
  await expect(page.getByRole("button", { name: /^Morning routine/ }).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await shot("week");

  await link(page, "/upcoming").click();
  await expect(page.getByRole("button", { name: /Dentist/ })).toBeVisible();
  await shot("upcoming");

  await link(page, "/pending").click();
  await expect(page.getByRole("button", { name: "Fix bike" })).toBeVisible();
  await shot("pending");

  await link(page, "/someday").click();
  await expect(page.getByRole("button", { name: "Visit Lisbon" })).toBeVisible();
  await shot("someday");

  await link(page, "/week").click();
  // the phone shows one day: pick monday, which has the gym.
  if (isPhone(page)) await page.locator("button[aria-pressed]").first().click();
  await page.getByRole("button", { name: /^Gym/ }).first().dblclick();
  await expect(taskForm(page)).toBeVisible();
  await shot("task");
  await taskForm(page).getByRole("button", { name: "close" }).click();

  await link(page, "/settings").click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await shot("settings");
});
