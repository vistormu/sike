import { converges, expect, fillTask, link, newTask, taskForm, test } from "./fixtures";

const reminders = (sike: import("./fixtures").Sike, name: string) =>
  (sike.tasks().find(t => t.name === name) as unknown as { reminders: unknown[] }).reminders;

test("an every-week task saves reminders: amount, unit and mute", async ({ app, sike }) => {
  await link(app, "/week").click();
  await newTask(app);
  await fillTask(app, "Stretch", "Body", "Every week");
  const form = taskForm(app);
  await expect(form.getByRole("checkbox")).toHaveCount(0);
  await form.getByRole("button", { name: "add reminder" }).click();
  await form.getByRole("button", { name: "add reminder" }).click();
  const amounts = form.getByRole("textbox", { name: "Notify amount" });
  await amounts.nth(1).fill("15");
  await form.getByRole("group", { name: "Notify unit" }).nth(1).getByRole("button", { name: "h", exact: true }).click();
  await form.getByRole("button", { name: "mute reminder" }).nth(1).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(taskForm(app)).toHaveCount(0);
  await converges(sike, ts => ts.some(t => t.name === "Stretch"));
  expect(reminders(sike, "Stretch")).toEqual([
    { amount: 0, unit: "minutes", enabled: true },
    { amount: 15, unit: "hours", enabled: false },
  ]);
});

// "Sun, Dec 20": the label a date button carries in the popover.
const label = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });

test("an on-a-date task is one 36px row, has no all day, and is untimed when times are blank", async ({ app, sike }) => {
  await link(app, "/upcoming").click();
  await newTask(app);
  await fillTask(app, "Fair", "Fun", "On a date");
  const form = taskForm(app);
  await expect(form.getByText("All day")).toHaveCount(0);
  const day = sike.shift(13);
  await form.getByRole("textbox", { name: "Start", exact: true }).fill(day);
  await form.getByRole("textbox", { name: "End", exact: true }).fill(day);
  // start date, start time, end date and end time share one row of equal 36px boxes.
  const boxes = await Promise.all(["Start", "Start time", "End", "End time"].map(n => form.getByRole("textbox", { name: n, exact: true }).boundingBox()));
  for (const box of boxes) expect(box!.height).toBe(36);
  for (const box of boxes) expect(Math.abs(box!.y - boxes[0]!.y)).toBeLessThan(1);
  for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.x).toBeGreaterThan(boxes[i - 1]!.x + boxes[i - 1]!.width - 1);
  await form.getByRole("button", { name: "add reminder" }).click();
  await form.getByRole("textbox", { name: "Notify amount" }).fill("1");
  await form.getByRole("group", { name: "Notify unit" }).getByRole("button", { name: "d", exact: true }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(taskForm(app)).toHaveCount(0);
  await converges(sike, ts => ts.some(t => t.name === "Fair"));
  const fair = sike.tasks().find(t => t.name === "Fair")!;
  expect(fair).toMatchObject({ start_date: day, end_date: day, start_time: null, end_time: null });
  expect(reminders(sike, "Fair")).toEqual([{ amount: 1, unit: "days", enabled: true }]);
});

test("a weekly task with reminders moves to someday without them", async ({ app, sike }) => {
  sike.op("task", "add", "--user", "You", "--name", "Walk", "--area", sike.json<{ id: string; name: string }[]>("area", "list", "--user", "You")[0]!.id,
    "--kind", "weekly", "--days", "mon", "--start", "10:00", "--end", "11:00", "--reminders", '[{"amount":5,"unit":"minutes","enabled":true}]');
  await app.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await link(app, "/week").click();
  await app.getByRole("button", { name: /^Walk/ }).first().dblclick();
  const form = taskForm(app);
  await expect(form.getByRole("textbox", { name: "Notify amount" })).toHaveValue("5");
  await form.getByRole("group", { name: "When" }).getByRole("button", { name: "Someday", exact: true }).click();
  await form.getByRole("button", { name: "Save" }).click();
  await expect(taskForm(app)).toHaveCount(0);
  await converges(sike, ts => ts.some(t => t.name === "Walk" && t.kind === "someday"));
  expect(reminders(sike, "Walk")).toEqual([]);
});

test("the time picker sets hour then minute, and the end picker marks the start", async ({ app }) => {
  await link(app, "/week").click();
  await newTask(app);
  await fillTask(app, "Pick", "Body", "Every week");
  const form = taskForm(app);
  const start = form.getByRole("textbox", { name: "Start", exact: true });
  await start.click();
  const panel = app.getByRole("dialog", { name: "Start time" });
  await expect(panel.getByRole("button")).toHaveCount(24 + 12);
  await panel.getByRole("button", { name: "19", exact: true }).click();
  await panel.getByRole("button", { name: "30", exact: true }).click();
  await expect(start).toHaveValue("19:30");
  await expect(panel).toHaveCount(0);
  const end = form.getByRole("textbox", { name: "End", exact: true });
  await end.click();
  const endPanel = app.getByRole("dialog", { name: "End time" });
  await expect(endPanel.getByRole("button", { name: "19", exact: true })).toHaveCSS("border-top-style", "dashed");
  await expect(endPanel.getByRole("button", { name: "30", exact: true })).toHaveCSS("border-top-style", "dashed");
  await endPanel.getByRole("group", { name: "Hour" }).getByRole("button", { name: "20", exact: true }).click();
  await endPanel.getByRole("group", { name: "Minute" }).getByRole("button", { name: "00", exact: true }).click();
  await expect(end).toHaveValue("20:00");
});

test("the end date picker marks the start date and opens on its month", async ({ app, sike }) => {
  await link(app, "/upcoming").click();
  await newTask(app);
  await fillTask(app, "Trip", "Fun", "On a date");
  const form = taskForm(app);
  const day = sike.shift(45);
  await form.getByRole("textbox", { name: "Start", exact: true }).fill(day);
  await form.getByRole("textbox", { name: "End", exact: true }).click();
  const panel = app.getByRole("dialog", { name: "End" });
  await expect(panel.getByRole("button", { name: label(day), exact: true })).toHaveCSS("border-top-style", "dashed");
});

test("pickers stay inside the viewport from every trigger", async ({ app }) => {
  const inside = async (dialog: import("@playwright/test").Locator) => {
    const box = (await dialog.boundingBox())!;
    const width = app.viewportSize()!.width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
  };
  await link(app, "/upcoming").click();
  await newTask(app);
  await fillTask(app, "Clamp", "Fun", "On a date");
  const form = taskForm(app);
  for (const [name, dialog] of [["Start", "Start"], ["Start time", "Start time"], ["End", "End"], ["End time", "End time"]] as const) {
    await form.getByRole("textbox", { name, exact: true }).click();
    await inside(app.getByRole("dialog", { name: dialog, exact: true }));
    await app.keyboard.press("Escape");
  }
  await form.getByRole("group", { name: "When" }).getByRole("button", { name: "Every week", exact: true }).click();
  await form.getByRole("button", { name: "add time" }).click();
  for (const name of ["Start", "End"]) {
    await form.getByRole("textbox", { name, exact: true }).first().click();
    await inside(app.getByRole("dialog", { name: `${name} time`, exact: true }));
    await app.keyboard.press("Escape");
  }
});
