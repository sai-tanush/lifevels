import { test, expect } from "@playwright/test";
import { createTracker, plannerYear, todayISO, uniqueName } from "./helpers";

test("manual goal with quarter and week children, roll-up, edit, complete and delete", async ({
  page,
}) => {
  const yearTitle = uniqueName("Year Goal");
  const quarterTitle = uniqueName("Quarter Goal");
  const monthTitle = uniqueName("Month Goal");
  const weekTitle = uniqueName("Week Goal");
  const editedTitle = uniqueName("Edited Goal");

  await page.goto("/goals");
  await expect(page.getByRole("heading", { name: "Goals", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "New goal" }).click();

  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(yearTitle);
  await dialog.getByLabel("Level").selectOption("year");
  await dialog.getByLabel("Manual progress (%)").fill("50");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();

  const yearLink = page.getByRole("link", { name: new RegExp(yearTitle) });
  await expect(yearLink).toBeVisible();
  await yearLink.click();
  await expect(page).toHaveURL(/\/goals\/[^/?]+$/);
  await expect(page.getByRole("heading", { name: yearTitle, level: 1 })).toBeVisible();
  await expect(page.getByText("Manual — you update progress")).toBeVisible();
  const yearUrl = page.url();

  await page.getByRole("button", { name: "Add quarter goal" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(quarterTitle);
  await dialog.getByLabel("Manual progress (%)").fill("50");
  await dialog.getByRole("button", { name: "Add sub-goal" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: new RegExp(quarterTitle) })).toBeVisible();
  await page.getByRole("link", { name: new RegExp(quarterTitle) }).click();
  await expect(page.getByRole("heading", { name: quarterTitle, level: 1 })).toBeVisible();
  const quarterUrl = page.url();

  await page.getByRole("button", { name: "Add month goal" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(monthTitle);
  await dialog.getByLabel("Manual progress (%)").fill("50");
  await dialog.getByRole("button", { name: "Add sub-goal" }).click();
  await expect(dialog).toBeHidden();
  const monthLink = page.getByRole("link", { name: new RegExp(monthTitle) });
  await expect(monthLink).toBeVisible();
  await monthLink.click();
  await expect(page.getByRole("heading", { name: monthTitle, level: 1 })).toBeVisible();
  const monthUrl = page.url();
  expect(monthUrl).not.toBe(quarterUrl);

  await page.getByRole("button", { name: "Add week goal" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(weekTitle);
  await dialog.getByLabel("Manual progress (%)").fill("50");
  await dialog.getByRole("button", { name: "Add sub-goal" }).click();
  await expect(dialog).toBeHidden();
  const weekLink = page.getByRole("link", { name: new RegExp(weekTitle) });
  await expect(weekLink).toBeVisible();
  await weekLink.click();
  await expect(page).toHaveURL(/\/goals\/[^/?]+$/);
  await expect(page.getByRole("heading", { name: weekTitle, level: 1 })).toBeVisible();
  await expect(page.getByText("Week ·", { exact: false })).toBeVisible();
  expect(page.url()).not.toBe(monthUrl);

  await page.goto(yearUrl);
  await expect(page.getByRole("heading", { name: yearTitle, level: 1 })).toBeVisible();
  await expect(page.getByText("Roll-up", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Averaged from 1 sub-goal.")).toBeVisible();
  await expect(page.getByText("50%", { exact: true }).first()).toBeVisible();

  await page.getByRole("button", { name: "Edit goal" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(editedTitle);
  await dialog.getByRole("button", { name: "Save goal" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("heading", { name: editedTitle, level: 1 })).toBeVisible();

  await page.getByLabel("Goal status").selectOption("completed");
  await expect(page.getByLabel("Goal status")).toHaveValue("completed");
  await page.reload();
  await expect(page.getByLabel("Goal status")).toHaveValue("completed");

  await page.getByRole("button", { name: "Delete goal" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/goals$/);
  await expect(page.getByRole("link", { name: new RegExp(editedTitle) })).toHaveCount(0);
});

test("metric-bound goal tracks a tracker", async ({ page }) => {
  const trackerName = uniqueName("Metric Tracker");
  const goalTitle = uniqueName("Metric Goal");
  await createTracker(page, {
    name: trackerName,
    kind: "Count",
    unit: "pages",
    period: "Day",
  });

  await page.goto("/goals");
  await page.getByRole("button", { name: "New goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(goalTitle);
  await dialog.getByLabel("Period start").fill(todayISO());
  await dialog.getByLabel("Period end").fill(`${plannerYear()}-12-31`);
  await dialog
    .getByLabel("Track automatically from")
    .selectOption({ label: `${trackerName} (pages)` });
  await dialog.getByLabel("Target value").fill("100");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name: new RegExp(goalTitle) }).click();
  await expect(page.getByRole("heading", { name: goalTitle, level: 1 })).toBeVisible();
  await expect(page.getByText(`${trackerName} (pages)`).first()).toBeVisible();
  await expect(page.getByText("Metric", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("0 pages / 100 pages")).toBeVisible();
  const goalUrl = page.url();

  await page.goto("/hobbies");
  const quickInput = page.getByLabel(`${trackerName} value for today`);
  await quickInput.fill("50");
  await quickInput.locator("xpath=ancestor::form").getByRole("button", { name: "Log" }).click();
  await expect(quickInput).toHaveValue("");

  await page.goto(goalUrl);
  await expect(page.getByText("50 pages / 100 pages")).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: `${goalTitle} progress` }),
  ).toHaveAttribute("aria-valuenow", "50");
});

test("weekly planning page renders and adds a weekly goal", async ({ page }) => {
  const title = uniqueName("Weekly Goal");
  await page.goto("/goals/week");
  await expect(page.getByRole("heading", { name: "Weekly planning", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This week's goals" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "This week's tasks" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Last week" })).toBeVisible();

  await page.getByRole("button", { name: "Add weekly goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(title);
  await dialog.getByLabel("Level").selectOption("week");
  await dialog.getByLabel("Manual progress (%)").fill("25");
  await dialog.getByRole("button", { name: "Add week goal" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
});
