import { test, expect } from "@playwright/test";
import { todayISO, uniqueName, waitForHydrated } from "./helpers";

test("mobile bottom nav and quick-add sheet create task and expense", async ({ page }) => {
  const today = todayISO();
  const taskTitle = uniqueName("Mobile task");
  const expenseNote = uniqueName("Mobile expense");

  await page.goto("/dashboard");
  const nav = page.getByRole("navigation", { name: "Primary" });
  await expect(nav).toBeVisible();

  await nav.getByRole("link", { name: "Goals" }).click();
  await expect(page).toHaveURL(/\/goals$/);
  await expect(page.getByRole("heading", { name: "Goals", level: 1 })).toBeVisible();

  await nav.getByRole("link", { name: "Today" }).click();
  await expect(page).toHaveURL(new RegExp(`/daily/${today}$`));

  await nav.getByRole("link", { name: "Analytics" }).click();
  await expect(page).toHaveURL(/\/analytics$/);

  // Quick-add sheet: task.
  await nav.getByRole("button", { name: "Quick add" }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /^Task/ }).click();
  await dialog.getByLabel("Task").fill(taskTitle);
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/tasks?view=today");
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();

  // Quick-add sheet: expense.
  const navAgain = page.getByRole("navigation", { name: "Primary" });
  await navAgain.getByRole("button", { name: "Quick add" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: /^Expense/ }).click();
  await dialog.getByLabel("Amount (₹)").fill("123");
  await dialog.getByLabel("Note (optional)").fill(expenseNote);
  await dialog.getByRole("button", { name: "Add expense" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/finance/transactions");
  await expect(page.getByRole("button", { name: new RegExp(expenseNote) })).toBeVisible();
});

test("no horizontal overflow on main routes", async ({ page }) => {
  const routes = [
    "/dashboard",
    "/daily",
    "/calendar",
    "/goals",
    "/goals/week",
    "/tasks?view=today",
    "/tasks?view=upcoming",
    "/tasks?view=backlog",
    "/tasks?view=board",
    "/hobbies",
    "/body",
    "/learning",
    "/finance",
    "/finance/transactions",
    "/finance/budgets",
    "/finance/savings",
    "/finance/recurring",
    "/finance/categories",
    "/finance/import",
    "/reviews",
    "/vision",
    "/analytics",
    "/analytics?tab=habits",
    "/analytics?tab=finance",
    "/settings",
    "/settings/preferences",
    "/settings/areas",
    "/settings/integrations",
    "/settings/notifications",
    "/settings/data",
    "/settings/account",
    "/gym",
    "/gym/quest",
    "/gym/log",
    "/gym/records",
  ];
  const failures: string[] = [];

  for (const route of routes) {
    const response = await page.goto(route);
    await page.locator("main").waitFor({ state: "visible" });
    await page.waitForTimeout(120);
    const { scrollWidth, innerWidth } = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    if ((response?.status() ?? 0) >= 400) {
      failures.push(`${route}: HTTP ${response?.status()}`);
    }
    if (scrollWidth > innerWidth) {
      failures.push(`${route}: scrollWidth=${scrollWidth} > innerWidth=${innerWidth}`);
    }
  }

  expect(failures).toEqual([]);
});

test("mobile layout keeps the last row clear and one add-task entry on Today", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const today = todayISO();
  const taskTitle = uniqueName("Mobile layout task");

  await page.goto("/tasks?view=today");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await page.getByLabel("Quick add task").fill(taskTitle);
  await page.getByLabel("Quick add task").press("Enter");
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();

  // The keyboard shortcut chip is hidden on small screens.
  await expect(page.locator("header.lifeos-topbar kbd").filter({ hasText: "⌘K" })).toBeHidden();

  // Content padding clears the bottom nav plus the floating buttons.
  const mainPaddingBottom = await page
    .locator("main")
    .evaluate((element) => parseFloat(getComputedStyle(element).paddingBottom));
  expect(mainPaddingBottom).toBeGreaterThanOrEqual(128);

  // The floating assistant button stays off the row action menu.
  const launcher = page.locator("[data-agent-launcher]");
  await expect(launcher).toBeVisible();
  const launcherBox = await launcher.boundingBox();
  const taskActions = page.getByRole("button", { name: `Task actions for ${taskTitle}` });
  await expect(taskActions).toBeVisible();
  const actionsBox = await taskActions.boundingBox();
  expect(launcherBox).not.toBeNull();
  expect(actionsBox).not.toBeNull();
  expect(launcherBox!.x + launcherBox!.width).toBeLessThan(actionsBox!.x + 1);

  // Today keeps only the inline quick-add box on mobile (the duplicate is hidden).
  await page.goto("/daily");
  await expect(page).toHaveURL(new RegExp(`/daily/${today}$`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator('input[aria-label="Quick add task"]:visible')).toHaveCount(1);
});
