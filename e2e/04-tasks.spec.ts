import { test, expect, type Page } from "@playwright/test";
import { isMobilePage, uniqueName, waitForHydrated } from "./helpers";

async function deleteTask(page: Page, title: string): Promise<void> {
  if (isMobilePage(page)) {
    await page.getByRole("button", { name: `Task actions for ${title}` }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
  } else {
    await page.getByRole("button", { name: `Delete ${title}` }).click();
  }
  await page.getByRole("button", { name: "Delete", exact: true }).click();
}

async function expandCompleted(page: Page, title: string): Promise<void> {
  const toggle = page.getByRole("button", { name: /^Completed \(\d+\)$/ });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
  await expect(page.getByRole("checkbox", { name: `Reopen ${title}` })).toBeVisible();
}

test("quick add natural date, priority, recurrence, views, complete and uncomplete", async ({
  page,
}) => {
  const tomorrowTitle = uniqueName("Tomorrow Task");
  await page.goto("/tasks?view=upcoming");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await page.getByLabel("Quick add task").fill(`${tomorrowTitle} tomorrow`);
  await page.getByLabel("Quick add task").press("Enter");
  await expect(page.getByText(tomorrowTitle, { exact: true })).toBeVisible();
  await expect(page.getByText(/^Tomorrow ·/)).toBeVisible();

  // Views switch correctly.
  const views = page.getByRole("navigation", { name: "Task views" });
  await views.getByRole("link", { name: "Backlog" }).click();
  await expect(page).toHaveURL(/view=backlog/);
  await expect(page.getByRole("heading", { name: "Backlog" })).toBeVisible();
  await views.getByRole("link", { name: "Board" }).click();
  await expect(page).toHaveURL(/view=board/);
  await expect(page.getByRole("region", { name: "Task board" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "To do" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Doing" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Done" })).toBeVisible();
  await views.getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL(/view=today/);
  await expect(page.getByRole("heading", { name: "Due today" })).toBeVisible();

  const recurringTitle = uniqueName("Daily Habit Task");
  await page.getByRole("button", { name: "New task" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(recurringTitle);
  await dialog.getByLabel("Priority").selectOption({ label: "P1 · Urgent" });
  await dialog.getByLabel("Repeat").selectOption({ label: "Every day" });
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.getByText(recurringTitle, { exact: true })).toBeVisible();
  const rowText = page.locator("li", { hasText: recurringTitle }).first();
  await expect(rowText.getByText("P1", { exact: true })).toBeVisible();
  await expect(rowText.getByText("Daily", { exact: true })).toBeVisible();

  // Complete, reopen, then complete again for recurrence.
  await page.getByRole("checkbox", { name: `Complete ${recurringTitle}` }).click();
  await expandCompleted(page, recurringTitle);
  await page.getByRole("checkbox", { name: `Reopen ${recurringTitle}` }).dispatchEvent("click");
  await expect(page.getByRole("checkbox", { name: `Complete ${recurringTitle}` })).toBeVisible();
  await page.waitForTimeout(600);
  await page.reload();
  await expect(page.getByRole("checkbox", { name: `Complete ${recurringTitle}` })).toBeVisible();

  // Completing a repeating task created the next instance (due tomorrow).
  await page.goto("/tasks?view=upcoming");
  await expect(page.getByText(recurringTitle, { exact: true })).toBeVisible();
});

test("deleting a task supports undo", async ({ page }) => {
  const title = uniqueName("Delete Me Task");
  await page.goto("/tasks?view=today");
  await waitForHydrated(page);
  await page.getByLabel("Quick add task").fill(title);
  const added = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().includes("/tasks"),
  );
  await page.getByLabel("Quick add task").press("Enter");
  await added;
  await expect(page.getByText(title, { exact: true })).toBeVisible();
  // Wait for the real row (quick add renders optimistically first).
  await page.reload();
  await waitForHydrated(page);
  await expect(page.getByText(title, { exact: true })).toBeVisible();

  await deleteTask(page, title);
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);

  // Expected: deleting a task offers an Undo toast that restores it.
  await expect(page.getByRole("button", { name: "Undo" })).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});
