import { test, expect } from "@playwright/test";
import { todayISO, uniqueName } from "./helpers";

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
