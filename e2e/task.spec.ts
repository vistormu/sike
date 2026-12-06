import { converges, expect, fillTask, link, newTask, taskForm, test } from "./fixtures";

test("create a pending task, it lands in its card and on the server", async ({ app, sike }) => {
  await link(app, "/pending").click();
  await newTask(app);
  await expect(taskForm(app)).toBeVisible();
  await fillTask(app, "Buy stamps", "Admin", "Pending");
  await taskForm(app).getByRole("button", { name: "Save" }).click();
  await expect(taskForm(app)).toHaveCount(0);
  await expect(app.getByRole("region", { name: "Admin" }).getByRole("button", { name: "Buy stamps" })).toBeVisible();
  await converges(sike, ts => ts.some(t => t.name === "Buy stamps" && t.kind === "pending"));
});

test("plus presets When from the current tab", async ({ app }) => {
  for (const [tab, when] of [["/week", "Every week"], ["/upcoming", "On a date"], ["/pending", "Pending"], ["/someday", "Someday"]] as const) {
    await link(app, tab).click();
    await newTask(app);
    await expect(taskForm(app).getByRole("button", { name: when, exact: true })).toHaveAttribute("aria-pressed", "true");
    await taskForm(app).getByRole("button", { name: "close" }).click();
    await expect(taskForm(app)).toHaveCount(0);
  }
});

test("create an every-week task with a time range", async ({ app, sike }) => {
  await link(app, "/week").click();
  await newTask(app);
  await fillTask(app, "Yoga", "Body", "Every week");
  const form = taskForm(app);
  await form.getByRole("textbox", { name: "Start" }).fill("0730");
  await form.getByRole("textbox", { name: "End" }).fill("08:30");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(taskForm(app)).toHaveCount(0);
  await converges(sike, ts => ts.some(t => t.name === "Yoga" && t.kind === "weekly"));
  const yoga = sike.tasks().find(t => t.name === "Yoga")!;
  const placements = sike.json<{ start_time: string; end_time: string }[]>("placement", "list", "--task", yoga.id);
  expect(placements).toMatchObject([{ start_time: "07:30", end_time: "08:30" }]);
});

test("edit a task by selecting then tapping it again", async ({ app, sike }) => {
  await link(app, "/pending").click();
  const row = app.getByRole("button", { name: "Fix bike" });
  await row.click();
  await row.click();
  await expect(taskForm(app)).toBeVisible();
  await expect(taskForm(app).getByRole("textbox").first()).toHaveValue("Fix bike");
  await taskForm(app).getByRole("textbox").first().fill("Fix the bike");
  await taskForm(app).getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("button", { name: "Fix the bike" })).toBeVisible();
  await converges(sike, ts => ts.some(t => t.name === "Fix the bike") && !ts.some(t => t.name === "Fix bike"));
});

test("changing When moves the task to another tab", async ({ app, sike }) => {
  await link(app, "/pending").click();
  await app.getByRole("button", { name: "Fix bike" }).dblclick();
  await taskForm(app).getByRole("group", { name: "When" }).getByRole("button", { name: "Someday", exact: true }).click();
  await taskForm(app).getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("button", { name: "Fix bike" })).toHaveCount(0);
  await link(app, "/someday").click();
  await expect(app.getByRole("button", { name: "Fix bike" })).toBeVisible();
  await converges(sike, ts => ts.some(t => t.name === "Fix bike" && t.kind === "someday"));
});

test("escape deselects, then closes a form", async ({ app }) => {
  await link(app, "/pending").click();
  const row = app.getByRole("button", { name: "Fix bike" });
  await row.click();
  await app.keyboard.press("Escape");
  await row.click();
  await row.click();
  await expect(taskForm(app).getByRole("textbox").first()).toBeFocused();
  await app.keyboard.press("Escape");
  await expect(taskForm(app)).toHaveCount(0);
});

test("delete runs at once with an undo toast that restores it", async ({ app, sike }) => {
  await link(app, "/pending").click();
  await app.getByRole("button", { name: "Fix bike" }).dblclick();
  await taskForm(app).getByRole("button", { name: "Delete" }).click();
  await expect(app.getByRole("button", { name: "Fix bike" })).toHaveCount(0);
  const toast = app.getByRole("status");
  await expect(toast).toContainText("task deleted");
  // the + hides while the toast floats where it would sit.
  await expect(app.getByRole("button", { name: /new task/i })).toHaveCount(0);
  await converges(sike, ts => !ts.some(t => t.name === "Fix bike"));
  await toast.getByRole("button", { name: "Undo" }).click();
  await expect(app.getByRole("button", { name: "Fix bike" })).toBeVisible();
  await converges(sike, ts => ts.some(t => t.name === "Fix bike"));
});

test("delete without undo stays deleted after the toast goes", async ({ app, sike }) => {
  await link(app, "/pending").click();
  await app.getByRole("button", { name: "Fix bike" }).dblclick();
  await taskForm(app).getByRole("button", { name: "Delete" }).click();
  await expect(app.getByRole("status")).toHaveCount(0, { timeout: 10_000 });
  await expect(app.getByRole("button", { name: /new task/i })).toBeVisible();
  await converges(sike, ts => !ts.some(t => t.name === "Fix bike"));
});

test("a bad time shows an error toast and keeps the form", async ({ app }) => {
  await link(app, "/week").click();
  await newTask(app);
  await fillTask(app, "Broken", "Self", "Every week");
  await taskForm(app).getByRole("textbox", { name: "Start" }).fill("nope");
  await taskForm(app).getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("alert")).toBeVisible();
  await expect(taskForm(app)).toBeVisible();
});

test("changes made on the server arrive in the open app", async ({ app, sike }) => {
  await link(app, "/pending").click();
  const admin = sike.json<{ id: string; name: string }[]>("area", "list", "--user", "You").find(a => a.name === "Admin")!;
  sike.op("task", "add", "--user", "You", "--area", admin.id, "--name", "From the terminal", "--kind", "pending");
  await app.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(app.getByRole("button", { name: "From the terminal" })).toBeVisible({ timeout: 15_000 });
});
