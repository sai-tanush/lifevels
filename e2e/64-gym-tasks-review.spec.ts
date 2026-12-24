import { test, expect, type Page } from "@playwright/test";
import { addDays, resetGymPrs, resetTodayGymProgress, todayISO, uniqueName, withE2eDb } from "./helpers";

async function dismissAwakening(page: Page): Promise<void> {
  const overlay = page.getByRole("dialog", { name: "Hunter System awakening" });
  const shown = await overlay
    .waitFor({ state: "visible", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (shown) {
    await overlay.getByRole("button", { name: "Skip intro" }).click();
    await expect(overlay).toBeHidden();
  }
}

function gymXpTotal(): number {
  return withE2eDb((sqlite) => {
    const row = sqlite
      .prepare("select coalesce(sum(xp), 0) as total from xp_events where module = 'gym'")
      .get() as { total: number };
    return Number(row.total);
  });
}

function clearFinanceData(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from fin_transfers").run();
    sqlite.prepare("delete from fin_pockets").run();
    sqlite.prepare("delete from inv_valuations").run();
    sqlite.prepare("delete from inv_holdings").run();
    sqlite.prepare("delete from transactions").run();
    sqlite
      .prepare(
        "update recurring_transactions set account_id = null, pocket_id = null where account_id is not null or pocket_id is not null",
      )
      .run();
    sqlite.prepare("delete from fin_accounts").run();
  });
}

test("gym logger rejects oversized sets inline and keeps typed values", async ({ page }) => {
  resetTodayGymProgress();
  await page.goto("/gym/log");
  await dismissAwakening(page);
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();

  // Pick a strength exercise from the library.
  await page.getByRole("button", { name: /Push-ups/ }).first().click();
  await page.locator("#set-reps").fill("5000");
  await page.locator("#set-weight").fill("900");
  await page.getByRole("button", { name: "Set", exact: true }).click();

  await expect(
    page.locator('p[role="alert"]').filter({ hasText: "Reps must be between 1 and 1000." }),
  ).toBeVisible();
  await expect(page.locator("#set-reps")).toHaveValue("5000");
  await expect(page.locator("#set-weight")).toHaveValue("900");
  await expect(page.getByText("5000 × 900 kg")).toHaveCount(0);

  // Weight limit too, with typed values preserved.
  await page.locator("#set-reps").fill("10");
  await page.locator("#set-weight").fill("1500");
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(
    page.locator('p[role="alert"]').filter({ hasText: "Weight must be between 0 and 1000 kg." }),
  ).toBeVisible();
  await expect(page.locator("#set-reps")).toHaveValue("10");
  await expect(page.locator("#set-weight")).toHaveValue("1500");

  await page.locator("#set-weight").fill("-5");
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(
    page.locator('p[role="alert"]').filter({ hasText: "Weight must be between 0 and 1000 kg." }),
  ).toBeVisible();
  await expect(page.locator("#set-reps")).toHaveValue("10");
  await expect(page.locator("#set-weight")).toHaveValue("-5");

  await page.getByRole("button", { name: "Discard workout" }).click();
  await page.getByRole("button", { name: "Yes, discard" }).click();
  await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();
});

test("implausible sets are logged with a note but earn no XP or PR", async ({ page }) => {
  resetTodayGymProgress();
  resetGymPrs();
  const xpBefore = gymXpTotal();

  await page.goto("/gym/log");
  await dismissAwakening(page);
  await page.getByRole("button", { name: "Start empty workout" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await page.getByRole("button", { name: /Push-ups/ }).first().click();

  await page.locator("#set-reps").fill("200");
  await page.locator("#set-weight").fill("400");
  await page.getByRole("button", { name: "Set", exact: true }).click();

  await expect(page.getByText("200 × 400 kg").first()).toBeVisible();
  await expect(page.getByText("Logged. Too high to count for XP.")).toBeVisible();
  expect(gymXpTotal()).toBe(xpBefore);
  const prCount = withE2eDb((sqlite) => {
    const row = sqlite.prepare("select count(*) as count from personal_records").get() as {
      count: number;
    };
    return Number(row.count);
  });
  expect(prCount).toBe(0);

  await page.getByRole("button", { name: "Discard workout" }).click();
  await page.getByRole("button", { name: "Yes, discard" }).click();
  await expect(page.getByRole("button", { name: "Start empty workout" })).toBeVisible();
});

test("net worth hides the vs last month delta on day one and shows it with older data", async ({
  page,
}) => {
  const today = todayISO();
  const lastMonth = addDays(`${today.slice(0, 7)}-01`, -1);
  clearFinanceData();

  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert into fin_accounts (id, name, type, opening_balance_paise, opening_date) values (?, ?, 'savings', ?, ?)",
      )
      .run(uniqueName("DayOne-id"), uniqueName("DayOne"), 15_000_000, today);
  });

  await page.goto("/dashboard");
  const dashboardNetWorth = page.getByTestId("dashboard-net-worth");
  await expect(dashboardNetWorth).toBeVisible();
  await expect(dashboardNetWorth).toContainText("Started this month");
  await expect(dashboardNetWorth).not.toContainText("vs last month");

  await page.goto("/finance");
  const financeNetWorth = page.locator('[data-tour="finance-networth"]');
  await expect(financeNetWorth.getByTestId("net-worth-tile")).toBeVisible();
  await expect(financeNetWorth).toContainText("Started this month");
  await expect(financeNetWorth).not.toContainText("vs last month");

  clearFinanceData();
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert into fin_accounts (id, name, type, opening_balance_paise, opening_date) values (?, ?, 'savings', ?, ?)",
      )
      .run(uniqueName("Older-id"), uniqueName("Older"), 0, lastMonth);
    sqlite
      .prepare(
        "insert into fin_accounts (id, name, type, opening_balance_paise, opening_date) values (?, ?, 'savings', ?, ?)",
      )
      .run(uniqueName("New-id"), uniqueName("New"), 15_000_000, today);
  });

  await page.goto("/dashboard");
  await expect(page.getByTestId("dashboard-net-worth")).toContainText(
    "+₹1,50,000 vs last month",
  );
});

test("task quick add parses natural language on Tasks and Today", async ({ page }) => {
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const title = uniqueName("Pay rent");
  const financeAreaId = withE2eDb((sqlite) => {
    const row = sqlite.prepare("select id from areas where lower(name) = 'finance'").get() as
      | { id: string }
      | undefined;
    return row?.id ?? null;
  });

  await page.goto("/tasks?view=upcoming");
  await expect(page.getByText("Try: Call Mum tomorrow p1")).toBeVisible();
  await page.getByLabel("Quick add task").fill(`${title} tomorrow p1 #finance`);
  await page.getByLabel("Quick add task").press("Enter");

  const row = page.locator("li", { hasText: title }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText("P1");
  await expect(row).toContainText("Finance");
  await expect(row).toContainText("Tomorrow");

  await page.reload();
  const savedRow = page.locator("li", { hasText: title }).first();
  await expect(savedRow).toBeVisible();
  await expect(savedRow).toContainText("P1");
  await expect(savedRow).toContainText("Finance");

  const saved = withE2eDb((sqlite) => {
    const result = sqlite
      .prepare("select title, due_date, priority, area_id from tasks where title = ?")
      .get(title) as
      | { title: string; due_date: string | null; priority: string; area_id: string | null }
      | undefined;
    return result;
  });
  expect(saved).toMatchObject({
    title,
    due_date: tomorrow,
    priority: "urgent",
    area_id: financeAreaId,
  });

  // Today page add box uses the same parser.
  const todayTitle = uniqueName("Call Mum");
  const healthAreaId = withE2eDb((sqlite) => {
    const health = sqlite.prepare("select id from areas where lower(name) = 'health'").get() as
      | { id: string }
      | undefined;
    return health?.id ?? null;
  });
  await page.goto(`/daily/${today}`);
  await expect(page.getByText("Try: Call Mum tomorrow p1")).toBeVisible();
  await page.getByLabel("Quick add task").first().fill(`${todayTitle} tomorrow p2 #health`);
  await page.getByLabel("Quick add task").first().press("Enter");
  await expect(page.getByRole("status").filter({ hasText: "Task added." })).toBeVisible();

  const savedToday = withE2eDb((sqlite) => {
    return sqlite
      .prepare("select title, due_date, priority, area_id from tasks where title = ?")
      .get(todayTitle) as
      | { title: string; due_date: string | null; priority: string; area_id: string | null }
      | undefined;
  });
  expect(savedToday).toMatchObject({
    title: todayTitle,
    due_date: tomorrow,
    priority: "high",
    area_id: healthAreaId,
  });
});
