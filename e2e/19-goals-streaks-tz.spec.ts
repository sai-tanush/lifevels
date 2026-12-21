import { test, expect, type Page } from "@playwright/test";
import {
  addDays,
  createTracker,
  getGoalIdByTitle,
  plannerYear,
  resetLearningSessions,
  resetSavings,
  todayISO,
  uniqueName,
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
      page.getByText(
        `${index + 1} ${index === 0 ? "entry" : "entries"}, newest first.`,
      ),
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
