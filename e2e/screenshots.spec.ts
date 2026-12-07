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

// the v0.2.3 task form, pickers and pending highlight, compared against
// .cache/figma/v0.2.3. desktop writes the bare name, phone adds -phone, so the two
// projects never overwrite each other.
const V023 = process.env.SIKE_V023_SHOTS ?? join(process.cwd(), ".cache/playwright/v0.2.3");

test("capture the v0.2.3 form, pickers and pending highlight", async ({ page, sike }) => {
  const phone = isPhone(page);
  const size = phone ? "phone" : "desktop";
  const shot = (name: string, target: { screenshot: typeof page.screenshot } = page) =>
    target.screenshot({ path: join(V023, `${name}${phone ? "-phone" : ""}.png`) });
  await page.goto(sike.url);
  await page.getByRole("button", { name: /You/ }).click();
  await page.evaluate(() => document.fonts.ready);

  // every week: Gym on mon and wed, 18:00-19:30, a reminder at start and a muted 15.
  await link(page, "/week").click();
  if (phone) await page.locator("button[aria-pressed]").first().click();
  await page.getByRole("button", { name: /^Gym/ }).first().dblclick();
  let form = taskForm(page);
  await expect(form).toBeVisible();
  await form.getByRole("button", { name: "add reminder" }).click();
  await form.getByRole("button", { name: "add reminder" }).click();
  await form.getByRole("textbox", { name: "Notify amount" }).nth(1).fill("15");
  await form.getByRole("button", { name: "mute reminder" }).nth(1).click();
  await page.screenshot({ path: join(V023, `task-weekly-${size}.png`) });

  // the end time picker marks the start 18:00 (dashed) next to the picked 19:30.
  await form.getByRole("textbox", { name: "End", exact: true }).click();
  await shot("time-picker", page.getByRole("dialog", { name: "End time" }));
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "close" }).click();

  // on a date: Dentist tomorrow 11:00-12:00, a reminder 1 day before and a muted 30 min.
  await link(page, "/upcoming").click();
  await page.getByRole("button", { name: /^Dentist/ }).dblclick();
  form = taskForm(page);
  await form.getByRole("button", { name: "add reminder" }).click();
  await form.getByRole("textbox", { name: "Notify amount" }).fill("1");
  await form.getByRole("group", { name: "Notify unit" }).getByRole("button", { name: "d", exact: true }).click();
  await form.getByRole("button", { name: "add reminder" }).click();
  await form.getByRole("textbox", { name: "Notify amount" }).nth(1).fill("30");
  await form.getByRole("button", { name: "mute reminder" }).nth(1).click();
  await page.screenshot({ path: join(V023, `task-date-${size}.png`) });
  await form.getByRole("textbox", { name: "End", exact: true }).fill(sike.shift(3));
  await form.getByRole("textbox", { name: "End", exact: true }).click();
  await shot("date-picker", page.getByRole("dialog", { name: "End" }));
  await page.keyboard.press("Escape");
  await form.getByRole("button", { name: "close" }).click();

  // pending: a selected card row, first in its card and a later one.
  await link(page, "/pending").click();
  await page.getByRole("button", { name: "Call the bank" }).click();
  await shot("pending-selected");
});
