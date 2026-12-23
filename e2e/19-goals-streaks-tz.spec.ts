import { test, expect, type Page } from "@playwright/test";
import {
  addDays,
  createTracker,
  getGoalIdByTitle,
  openLearningLogger,
  plannerYear,
  resetLearningSessions,
  resetSavings,
  todayISO,
  uniqueName,
  waitForHydrated,
} from "./helpers";

async function logTrackerDay(page: Page, date: string, value: string, valueLabel: string) {
  await page.getByLabel("Date").fill(date);
  await page.getByLabel(valueLabel).fill(value);
  await page.getByRole("button", { name: "Save log" }).click();
}

test("tracker sum yearly goal matches the tracker page total", async ({ page }) => {
  const trackerName = uniqueName("Sum Tracker");
  const goalTitle = uniqueName("Tracker Sum Goal");
  const today = todayISO();
  const year = Number(today.slice(0, 4));
  await createTracker(page, {
    name: trackerName,
    kind: "Count",
    unit: "pages",
    target: "10",
    period: "Day",
  });

  await page.getByRole("link", { name: trackerName, exact: true }).click();
  await expect(page.getByRole("heading", { name: trackerName, level: 1 })).toBeVisible();

  const dates = [addDays(today, -2), addDays(today, -1), today];
  const values = ["4", "5", "6"];
  for (let index = 0; index < dates.length; index += 1) {
    await logTrackerDay(page, dates[index], values[index], "Value (pages)");
    await expect(
      page.getByText(`${index + 1} ${index === 0 ? "entry" : "entries"}, newest first.`),
    ).toBeVisible();
  }

  const totalTile = page.getByText(`Total in ${year}`).locator("..");
  await expect(totalTile).toContainText("15 pages");

  await page.goto("/goals");
  await page.getByRole("button", { name: "New goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(goalTitle);
  await dialog.getByLabel("Level").selectOption("year");
  await dialog.getByLabel("Period start").fill(dates[0]);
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
  await expect(page.getByText("15 pages / 100 pages")).toBeVisible();
});

test("savings total goal matches the finance savings page", async ({ page }) => {
  resetSavings();
  const savingsName = uniqueName("Savings Pot");
  const goalTitle = uniqueName("Savings Total Goal");
  const today = todayISO();

  await page.goto("/finance/savings");
  await expect(page.getByRole("heading", { name: "Savings goals", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "New goal" }).first().click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Goal name").fill(savingsName);
  await dialog.getByLabel("Target (₹)").fill("10000");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();

  const card = page.locator("li", { has: page.getByRole("heading", { name: savingsName }) });
  await expect(card).toBeVisible();
  for (const amount of ["1200", "800"]) {
    await card.getByRole("button", { name: "Add", exact: true }).click();
    const addDialog = page.getByRole("dialog");
    await expect(addDialog.getByRole("heading", { name: `Add to ${savingsName}` })).toBeVisible();
    await addDialog.getByLabel("Amount (₹)").fill(amount);
    await addDialog.getByRole("button", { name: "Add contribution" }).click();
    await expect(addDialog).toBeHidden();
  }
  await expect(card).toContainText("₹2,000");
  await expect(card).toContainText("₹10,000");

  await page.goto("/goals");
  await page.getByRole("button", { name: "New goal" }).click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(goalTitle);
  await dialog.getByLabel("Level").selectOption("year");
  await dialog.getByLabel("Period start").fill(today);
  await dialog.getByLabel("Period end").fill(`${plannerYear()}-12-31`);
  await dialog.getByLabel("Track automatically from").selectOption({ label: "Savings" });
  await dialog.getByLabel("Target value").fill("10000");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name: new RegExp(goalTitle) }).click();
  await expect(page.getByRole("heading", { name: goalTitle, level: 1 })).toBeVisible();
  await expect(page.getByText("₹2,000 / ₹10,000")).toBeVisible();
});

test("learning hours goal matches the learning page", async ({ page }) => {
  resetLearningSessions();
  const fieldName = uniqueName("Study Field");
  const goalTitle = uniqueName("Study Hours Goal");
  const today = todayISO();
  const [year, month] = today.split("-").map(Number);
  const monthStart = `${today.slice(0, 7)}-01`;
  const monthEnd = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);

  await page.goto("/learning");
  await waitForHydrated(page);
  await page
    .getByRole("button", { name: /Add a field|New field/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(fieldName);
  await dialog.getByRole("button", { name: "Add field" }).click();
  await expect(dialog).toBeHidden();

  await page
    .getByRole("link", { name: new RegExp(fieldName) })
    .first()
    .click();
  await expect(page.getByRole("heading", { name: fieldName, level: 1 })).toBeVisible();
  const logger = await openLearningLogger(page);
  await logger.getByText("Log manually", { exact: true }).click();
  await logger.getByLabel("Minutes", { exact: true }).fill("90");
  await logger.getByRole("button", { name: "Save session" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Logged 90 min." })).toBeVisible();

  await page.goto("/learning");
  await expect(page.getByText(/1\.5 h this month/).first()).toBeVisible();

  await page.goto("/goals");
  await waitForHydrated(page);
  await page.getByRole("button", { name: "New goal" }).click();
  const goalDialog = page.getByRole("dialog");
  await goalDialog.getByLabel("Title").fill(goalTitle);
  await goalDialog.getByLabel("Level").selectOption("month");
  await goalDialog.getByLabel("Period start").fill(monthStart);
  await goalDialog.getByLabel("Period end").fill(monthEnd);
  await goalDialog.getByLabel("Track automatically from").selectOption({ label: "Study hours" });
  await goalDialog.getByLabel("Target value").fill("10");
  await goalDialog.getByLabel("Unit").fill("h");
  const savedGoal = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().includes("/goals"),
    { timeout: 30_000 },
  );
  await goalDialog.getByRole("button", { name: "Add goal" }).click();
  await savedGoal;
  await expect(goalDialog).toBeHidden({ timeout: 30_000 });

  const goalId = getGoalIdByTitle(goalTitle);
  await page.goto(`/goals/${goalId}`);
  await expect(page.getByRole("heading", { name: goalTitle, level: 1 })).toBeVisible();
  await expect(page.getByText("Study hours").first()).toBeVisible();
  await expect(page.getByText("1.5 h / 10 h")).toBeVisible();
});

test("parent goal roll-up averages two sub-goals", async ({ page }) => {
  const parentTitle = uniqueName("Rollup Parent");
  const firstChild = uniqueName("Rollup Child A");
  const secondChild = uniqueName("Rollup Child B");

  await page.goto("/goals");
  await page.getByRole("button", { name: "New goal" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(parentTitle);
  await dialog.getByLabel("Level").selectOption("year");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name: new RegExp(parentTitle) }).click();
  await expect(page.getByRole("heading", { name: parentTitle, level: 1 })).toBeVisible();

  for (const [title, progress] of [
    [firstChild, "50"],
    [secondChild, "100"],
  ]) {
    await page.getByRole("button", { name: "Add quarter goal" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Title").fill(title);
    await dialog.getByLabel("Manual progress (%)").fill(progress);
    await dialog.getByRole("button", { name: "Add sub-goal" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  }

  await expect(page.getByRole("progressbar", { name: `${parentTitle} progress` })).toHaveAttribute(
    "aria-valuenow",
    "75",
  );
  await expect(page.getByText("Roll-up", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Averaged from 2 sub-goals.")).toBeVisible();
  await expect(page.getByText("75%", { exact: true }).first()).toBeVisible();
});

test("daily tracker logged three consecutive days shows a 3-day streak everywhere", async ({
  page,
}) => {
  const trackerName = uniqueName("Streak Tracker");
  const today = todayISO();
  await createTracker(page, {
    name: trackerName,
    kind: "Count",
    unit: "pages",
    target: "1",
    period: "Day",
  });

  await page.getByRole("link", { name: trackerName, exact: true }).click();
  await expect(page.getByRole("heading", { name: trackerName, level: 1 })).toBeVisible();

  const dates = [addDays(today, -2), addDays(today, -1), today];
  for (let index = 0; index < dates.length; index += 1) {
    await logTrackerDay(page, dates[index], "5", "Value (pages)");
    await expect(
      page.getByText(`${index + 1} ${index === 0 ? "entry" : "entries"}, newest first.`),
    ).toBeVisible();
  }

  await expect(page.getByText("Current streak").locator("..")).toContainText("3 days");
  await expect(page.getByText("Best streak").locator("..")).toContainText("3 days");
  await expect(page.getByText(/3 days in a row/)).toBeVisible();

  await page.goto("/hobbies");
  const card = page.locator("li", { hasText: trackerName }).first();
  await expect(card).toContainText("3 day streak");

  await page.goto("/analytics?range=month&tab=habits");
  await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
  const table = page.getByRole("table", { name: "Tracker streaks" });
  await expect(table).toBeVisible();
  const row = table.locator("tbody tr", { hasText: trackerName });
  await expect(row).toBeVisible();
  await expect(row.locator("td").nth(1)).toHaveText("3d");
  await expect(row.locator("td").nth(2)).toHaveText("3d");
});
