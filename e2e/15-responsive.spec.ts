import { test, expect } from "@playwright/test";
import { plannerYear, todayISO, uniqueName, waitForHydrated, withE2eDb } from "./helpers";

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

function overlaps(
  a: { x: number; y: number; width: number; height: number },
  b: { x: number; y: number; width: number; height: number },
): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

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
  await expect(page.getByLabel("Quick add task")).toBeEnabled();

  for (const width of [390, 412]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 915 });
    // The keyboard shortcut chip is hidden on small screens.
    await expect(page.locator("header.lifeos-topbar kbd").filter({ hasText: "⌘K" })).toBeHidden();

    // Content padding clears the bottom nav plus the floating buttons.
    const mainPaddingBottom = await page
      .locator("main")
      .evaluate((element) => parseFloat(getComputedStyle(element).paddingBottom));
    expect(mainPaddingBottom).toBeGreaterThanOrEqual(144);

    // The floating assistant button stays off the row action menu and the bottom nav.
    const launcher = page.locator("[data-agent-launcher]");
    await expect(launcher).toBeVisible();
    const launcherBox = await launcher.boundingBox();
    const navBox = await page.getByRole("navigation", { name: "Primary" }).boundingBox();
    const taskActions = page.getByRole("button", { name: `Task actions for ${taskTitle}` });
    await taskActions.scrollIntoViewIfNeeded();
    await expect(taskActions).toBeVisible();
    const actionsBox = await taskActions.boundingBox();
    expect(launcherBox).not.toBeNull();
    expect(navBox).not.toBeNull();
    expect(actionsBox).not.toBeNull();
    expect(overlaps(launcherBox!, navBox!)).toBe(false);
    expect(overlaps(launcherBox!, actionsBox!)).toBe(false);
  }

  // Today keeps only the inline quick-add box on mobile (the duplicate is hidden).
  await page.goto("/daily");
  await expect(page).toHaveURL(new RegExp(`/daily/${today}$`));
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator('input[aria-label="Quick add task"]:visible')).toHaveCount(1);
});

test("long pages scroll their last content above the bottom nav at 390 and 412", async ({
  page,
}) => {
  const today = todayISO();
  const year = plannerYear();
  const prefix = `e2e15-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  const taskTitles = Array.from({ length: 45 }, (_, index) => `${prefix} task ${index}`);
  const goalTitles = Array.from({ length: 45 }, (_, index) => `${prefix} goal ${index}`);
  const notes = Array.from({ length: 45 }, (_, index) => `${prefix} note ${index}`);

  withE2eDb((sqlite) => {
    const insertTask = sqlite.prepare(
      "insert into tasks (id, title, due_date, status) values (?, ?, ?, 'todo')",
    );
    taskTitles.forEach((title, index) => insertTask.run(`${prefix}-task-${index}`, title, today));
    const insertGoal = sqlite.prepare(
      "insert into goals (id, title, level, period_start, period_end, status) values (?, ?, 'year', ?, ?, 'active')",
    );
    goalTitles.forEach((title, index) =>
      insertGoal.run(`${prefix}-goal-${index}`, title, `${year}-01-01`, `${year}-12-31`),
    );
    const insertTransaction = sqlite.prepare(
      "insert into transactions (id, date, amount_paise, type, note) values (?, ?, ?, 'expense', ?)",
    );
    notes.forEach((note, index) =>
      insertTransaction.run(`${prefix}-tx-${index}`, today, 1000 + index, note),
    );
  });

  try {
    for (const width of [390, 412]) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 915 });
      for (const route of [
        "/tasks?view=today",
        "/daily",
        "/finance/transactions",
        "/goals",
      ]) {
        await page.goto(route);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        const nav = page.getByRole("navigation", { name: "Primary" });
        await expect(nav).toBeVisible();
        const launcher = page.locator("[data-agent-launcher]");
        await expect(launcher).toBeVisible();
        const navBox = await nav.boundingBox();
        const launcherBox = await launcher.boundingBox();
        expect(navBox).not.toBeNull();
        expect(launcherBox).not.toBeNull();
        expect(overlaps(navBox!, launcherBox!)).toBe(false);

        const scrollMetrics = await page.evaluate(() => ({
          scrollHeight: document.documentElement.scrollHeight,
          bodyScrollHeight: document.body.scrollHeight,
          innerHeight: window.innerHeight,
          innerWidth: window.innerWidth,
          scrollWidth: document.documentElement.scrollWidth,
        }));
        expect(
          scrollMetrics.scrollHeight > scrollMetrics.innerHeight,
          `${route} at ${width}px should scroll: ${JSON.stringify(scrollMetrics)}`,
        ).toBe(true);
        await expect
          .poll(
            async () =>
              page.evaluate(() => {
                window.scrollTo(0, document.documentElement.scrollHeight);
                const content = document.querySelector("main [data-route-key]");
                return content ? content.getBoundingClientRect().bottom : Number.POSITIVE_INFINITY;
              }),
            { message: `${route} at ${width}px` },
          )
          .toBeLessThanOrEqual(Math.min(navBox!.y, launcherBox!.y));
      }
    }
  } finally {
    withE2eDb((sqlite) => {
      sqlite.prepare("delete from tasks where id like ?").run(`${prefix}%`);
      sqlite.prepare("delete from goals where id like ?").run(`${prefix}%`);
      sqlite.prepare("delete from transactions where id like ?").run(`${prefix}%`);
    });
  }
});
