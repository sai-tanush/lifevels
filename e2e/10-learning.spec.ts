import { test, expect, type Page } from "@playwright/test";
import { isMobilePage, openLearningLogger, uniqueName } from "./helpers";

async function closeMobileLogger(page: Page): Promise<void> {
  if (!isMobilePage(page)) return;
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();
}

test("learning field, item, manual session, timer and completion", async ({ page }) => {
  const fieldName = uniqueName("Field");
  const itemTitle = uniqueName("Book Item");
  const manualNote = uniqueName("Manual session");

  await page.goto("/learning");
  await expect(page.getByRole("heading", { name: "Learning", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: /Add a field|New field/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(fieldName);
  await dialog.getByRole("button", { name: "Add field" }).click();
  await expect(dialog).toBeHidden();

  const fieldLink = page.getByRole("link", { name: new RegExp(fieldName) }).first();
  await expect(fieldLink).toBeVisible();
  await fieldLink.click();
  await expect(page.getByRole("heading", { name: fieldName, level: 1 })).toBeVisible();

  // Create an item.
  await page.getByLabel("Title").fill(itemTitle);
  await page.getByLabel("Type").selectOption("book");
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByRole("heading", { name: itemTitle, level: 4 })).toBeVisible();

  // Manual session.
  let logger = await openLearningLogger(page);
  await logger.getByText("Log manually", { exact: true }).click();
  // Scoped by id because the sheet and hidden desktop logger share field ids.
  await logger.getByLabel("Item (optional)", { exact: true }).selectOption({ label: itemTitle });
  await logger.getByLabel("Minutes", { exact: true }).fill("45");
  await logger.getByLabel("Notes", { exact: true }).fill(manualNote);
  await logger.getByRole("button", { name: "Save session" }).click();
  await closeMobileLogger(page);
  await expect(page.getByRole("status").filter({ hasText: "Logged 45 min." })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Recent sessions" })).toBeVisible();
  await expect(page.getByText("45 min", { exact: true }).first()).toBeVisible();
  await expect(page.getByText(manualNote, { exact: true })).toBeVisible();

  // Timer start/stop with a short wait.
  logger = await openLearningLogger(page);
  await logger.getByRole("button", { name: "Start session" }).click();
  await expect(logger.getByRole("button", { name: "Stop & save" })).toBeVisible();
  await page.waitForTimeout(1300);
  await logger.getByRole("button", { name: "Stop & save" }).click();
  await closeMobileLogger(page);
  await expect(page.getByRole("status").filter({ hasText: /Logged \d+ min\./ })).toBeVisible();
  await expect(page.getByText("1 min", { exact: true }).first()).toBeVisible();

  // Mark the item done.
  const card = page
    .getByRole("heading", { name: itemTitle, level: 4 })
    .locator("xpath=ancestor::li");
  await card.getByRole("button", { name: "Edit", exact: true }).click();
  const editForm = page.locator("form", {
    has: page.getByRole("button", { name: "Save item" }),
  });
  await editForm.getByLabel("Status").selectOption("completed");
  await editForm.getByRole("button", { name: "Save item" }).click();
  await expect(page.getByText("100%", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: itemTitle, level: 4 })).toBeVisible();
  await expect(page.getByText("100%", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1 / 1", { exact: true }).first()).toBeVisible();
});
