import { test, expect } from "@playwright/test";
import { uniqueName } from "./helpers";

test("start weekly review, fill, save and see it in history", async ({ page }) => {
  const answer = uniqueName("Review wins");

  await page.goto("/reviews");
  await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Start review" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("link", { name: "Start review" }).first().click();
  await expect(page).toHaveURL(/\/reviews\/week\/\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole("heading", { name: "Weekly review", level: 1 })).toBeVisible();

  await page.getByLabel("Wins").fill(answer);
  await page.getByRole("button", { name: "Save review" }).click();
  await expect(page.getByRole("status")).toHaveText("Review saved.");

  await page.goto("/reviews");
  await expect(page.getByRole("heading", { name: "History" })).toBeVisible();
  await expect(page.getByText("Weekly review").first()).toBeVisible();
  await expect(page.getByText(answer, { exact: true })).toBeVisible();
});

test("vision theme and area statement persist", async ({ page }) => {
  const theme = uniqueName("Theme");
  const statement = uniqueName("Vision statement");
  const areaStatement = uniqueName("Health vision");

  await page.goto("/vision");
  await expect(page.getByRole("heading", { name: "Vision", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: /^(Set vision|Edit vision)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Year theme").fill(theme);
  await dialog.getByLabel("Vision statement").fill(statement);
  await dialog.getByLabel("Health", { exact: true }).fill(areaStatement);
  await dialog.getByRole("button", { name: "Save vision" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText(theme, { exact: true })).toBeVisible();
  await expect(page.getByText(statement, { exact: true })).toBeVisible();
  await expect(page.getByText(areaStatement, { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText(theme, { exact: true })).toBeVisible();
  await expect(page.getByText(statement, { exact: true })).toBeVisible();
  await expect(page.getByText(areaStatement, { exact: true })).toBeVisible();
});
