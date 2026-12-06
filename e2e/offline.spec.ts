import { converges, expect, fillTask, link, newTask, taskForm, test } from "./fixtures";

test("offline: create, edit and finish tasks, reload offline, converge on reconnect", async ({ app, context, sike }) => {
  await link(app, "/pending").click();
  // the service worker must control the page before the network goes.
  await app.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await app.reload();
  await expect.poll(() => app.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await expect(app.getByRole("button", { name: "Fix bike" })).toBeVisible();

  await context.setOffline(true);

  // create
  await newTask(app);
  await fillTask(app, "Offline stamps", "Admin", "Pending");
  await taskForm(app).getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("button", { name: "Offline stamps" })).toBeVisible();

  // edit
  await app.getByRole("button", { name: "Book haircut" }).dblclick();
  await taskForm(app).getByRole("textbox").first().fill("Book the haircut");
  await taskForm(app).getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("button", { name: "Book the haircut" })).toBeVisible();

  // complete (a done task is a deleted task)
  await app.getByRole("button", { name: "Answer Ana's email" }).dblclick();
  await taskForm(app).getByRole("button", { name: "Delete" }).click();
  await expect(app.getByRole("button", { name: "Answer Ana's email" })).toHaveCount(0);

  // nothing reached the server yet
  expect(sike.tasks().map(t => t.name)).not.toContain("Offline stamps");

  // reload offline: the shell and the local data are still there
  await app.reload();
  await expect(app.getByRole("button", { name: "Offline stamps" })).toBeVisible();
  await expect(app.getByRole("button", { name: "Book the haircut" })).toBeVisible();
  await expect(app.getByRole("button", { name: "Answer Ana's email" })).toHaveCount(0);

  await context.setOffline(false);
  await converges(sike, ts => {
    const names = ts.map(t => t.name);
    return names.includes("Offline stamps") && names.includes("Book the haircut") && !names.includes("Book haircut") && !names.includes("Answer Ana's email");
  });
  expect(sike.tasks().find(t => t.name === "Offline stamps")?.kind).toBe("pending");
});

test("offline: a weekly task made offline shows on the week and reaches the server", async ({ app, context, sike }) => {
  await app.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await app.reload();
  await expect.poll(() => app.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  await newTask(app);
  await fillTask(app, "Offline yoga", "Body", "Every week");
  await taskForm(app).getByRole("button", { name: "Save" }).click();
  await expect(app.getByRole("button", { name: /^Offline yoga/ })).not.toHaveCount(0);
  await context.setOffline(false);
  await app.evaluate(() => window.dispatchEvent(new Event("online")));
  await converges(sike, ts => ts.some(t => t.name === "Offline yoga" && t.kind === "weekly"));
  const task = sike.tasks().find(t => t.name === "Offline yoga")!;
  expect(sike.json<unknown[]>("placement", "list", "--task", task.id)).toHaveLength(1);
});
