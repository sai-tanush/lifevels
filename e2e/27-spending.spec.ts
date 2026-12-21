import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { todayISO, withE2eDb } from "./helpers";

const WEEK_DATE = "2026-03-10";
const MONDAY = "2026-03-09";
const TUESDAY = "2026-03-10";

function seedSpending(): { accountA: string; accountB: string; foodId: string } {
  return withE2eDb((sqlite) => {
    sqlite
      .prepare("delete from transactions where date between ? and ?")
      .run("2026-02-01", "2026-03-31");
    sqlite
      .prepare("delete from fin_transfers where date between ? and ?")
      .run("2026-02-01", "2026-03-31");
    sqlite.prepare("delete from budgets where month in ('2026-02', '2026-03')").run();
    sqlite.prepare("delete from fin_accounts where name like 'SpendTest %'").run();

    const accountA = randomUUID();
    const accountB = randomUUID();
    const insertAccount = sqlite.prepare(
      "insert into fin_accounts (id, name, type, opening_balance_paise, opening_date, color, archived, sort_order) values (?, ?, 'savings', ?, '2026-01-01', 'blue', 0, ?)",
    );
    insertAccount.run(accountA, "SpendTest A", 10_000_000, 0);
    insertAccount.run(accountB, "SpendTest B", 5_000_000, 1);

    const categoryId = (name: string, type: string) => {
      const row = sqlite
        .prepare("select id from fin_categories where name = ? and type = ? limit 1")
        .get(name, type) as { id: string } | undefined;
      if (!row) throw new Error(`Category not found: ${name} (${type})`);
      return row.id;
    };
    const food = categoryId("Food", "expense");
    const transport = categoryId("Transport", "expense");
    const rent = categoryId("Rent", "expense");
    const salary = categoryId("Salary", "income");

    const insertTx = sqlite.prepare(
      "insert into transactions (id, date, amount_paise, type, category_id, account, account_id, note) values (?, ?, ?, ?, ?, ?, ?, ?)",
    );
    const tx = (
      date: string,
      paise: number,
      type: "expense" | "income",
      category: string,
      accountId: string,
      accountName: string,
      note: string,
    ) => {
      insertTx.run(randomUUID(), date, paise, type, category, accountName, accountId, note);
    };

    // Week of Mon 9 Mar – Sun 15 Mar 2026: A ₹1,200 + B ₹300 on Mon, A ₹500 on Tue.
    tx(MONDAY, 120_000, "expense", food, accountA, "SpendTest A", "SpendTest A lunch");
    tx(MONDAY, 30_000, "expense", transport, accountB, "SpendTest B", "SpendTest B cab");
    tx(TUESDAY, 50_000, "expense", food, accountA, "SpendTest A", "SpendTest A coffee");
    // Previous week: ₹4,200 rent, so the March month total is ₹6,200.
    tx("2026-03-04", 420_000, "expense", rent, accountA, "SpendTest A", "SpendTest A rent");
    // Income never counts as spending.
    tx(TUESDAY, 900_000, "income", salary, accountA, "SpendTest A", "SpendTest A salary");

    return { accountA, accountB, foodId: food };
  });
}

function insertTransfer(accountA: string, accountB: string) {
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert into fin_transfers (id, date, amount_paise, from_account_id, to_account_id, note) values (?, ?, ?, ?, ?, ?)",
      )
      .run(randomUUID(), TUESDAY, 1_000_000, accountA, accountB, "SpendTest transfer");
  });
}

function viewLink(page: Page, name: "Day" | "Week" | "Month") {
  return page
    .getByRole("navigation", { name: "Spending view" })
    .getByRole("link", { name, exact: true });
}

async function expectTotal(page: Page, amount: string) {
  await expect(page.getByText(amount, { exact: true }).first()).toBeVisible();
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => {
    return document.documentElement.scrollWidth - window.innerWidth;
  });
  expect(overflow).toBeLessThanOrEqual(1);
}

test("spending day, week and month views with filters and transfers excluded", async ({ page }) => {
  const { accountA, accountB, foodId } = seedSpending();

  // Week view: Mon 9 Mar ₹1,500 + Tue 10 Mar ₹500 = ₹2,000.
  await page.goto(`/finance/spending?view=week&date=${WEEK_DATE}`);
  await expect(page.getByRole("heading", { name: "Spending", level: 1 })).toBeVisible();
  await expect(page.getByText("9 Mar – 15 Mar")).toBeVisible();
  await expectTotal(page, "₹2,000");
  await expect(page.getByText("-52% vs last week")).toBeVisible();

  // Category breakdown and top expenses render.
  await expect(page.getByRole("progressbar", { name: "Food share of spending" })).toBeVisible();
  await expect(page.getByText("SpendTest A lunch")).toBeVisible();

  // Head to Day view for Tuesday 10 Mar: ₹500, previous day ₹1,500.
  await viewLink(page, "Day").click();
  await expect(page).toHaveURL(new RegExp(`view=day.*date=${TUESDAY}`));
  await expectTotal(page, "₹500");
  await expect(page.getByText("SpendTest A coffee")).toBeVisible();

  // Prev/next day arrows move by one day.
  await page.getByRole("link", { name: "Previous day" }).click();
  await expect(page).toHaveURL(new RegExp(`date=${MONDAY}`));
  await expectTotal(page, "₹1,500");
  await expect(page.getByText("SpendTest A lunch")).toBeVisible();
  await expect(page.getByText("SpendTest B cab")).toBeVisible();
  await expect(page.getByText("+₹1,500 vs previous day")).toBeVisible();
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(page).toHaveURL(new RegExp(`date=${TUESDAY}`));

  // Tapping a bar in the 30-day strip opens that day.
  await page.getByRole("link", { name: /9 Mar.*₹1,500/ }).click();
  await expect(page).toHaveURL(new RegExp(`view=day.*date=${MONDAY}`));
  await expectTotal(page, "₹1,500");
  await page.getByRole("link", { name: "Next day" }).click();
  await expect(page).toHaveURL(new RegExp(`view=day.*date=${TUESDAY}`));

  // Week arrows move by a week; an empty week shows the empty state.
  await viewLink(page, "Week").click();
  await expect(page).toHaveURL(new RegExp(`view=week.*date=${TUESDAY}`));
  await expectTotal(page, "₹2,000");
  await page.getByRole("link", { name: "Next week" }).click();
  await expect(page).toHaveURL(/date=2026-03-17/);
  await expect(page.getByText("No spending this week")).toBeVisible();
  await page.getByRole("link", { name: "Previous week" }).click();
  await expect(page).toHaveURL(new RegExp(`date=${TUESDAY}`));
  await expectTotal(page, "₹2,000");

  // Month view: ₹1,500 + ₹500 + ₹4,200 = ₹6,200; average per day ₹200.
  await viewLink(page, "Month").click();
  await expect(page).toHaveURL(new RegExp(`view=month.*date=${TUESDAY}`));
  await expect(page.getByText("March 2026", { exact: true })).toBeVisible();
  await expectTotal(page, "₹6,200");
  await expectTotal(page, "₹200");
  await expect(page.getByRole("link", { name: "Budgets" }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Set budgets" })).toBeVisible();

  // Month arrows: February 2026 has no spending.
  await page.getByRole("link", { name: "Previous month" }).click();
  await expect(page).toHaveURL(/date=2026-02-10/);
  await expect(page.getByText("No spending this month")).toBeVisible();
  await page.getByRole("link", { name: "Next month" }).click();
  await expect(page).toHaveURL(/date=2026-03-10/);
  await expectTotal(page, "₹6,200");

  // Tapping a heatmap day opens that day.
  await page.getByRole("link", { name: /9 Mar 2026.*₹1,500/ }).click();
  await expect(page).toHaveURL(new RegExp(`view=day.*date=${MONDAY}`));
  await expectTotal(page, "₹1,500");

  // Today jumps to the current date.
  await page
    .getByRole("main")
    .getByRole("link", { name: "Today", exact: true })
    .click();
  await expect(page).toHaveURL(new RegExp(`date=${todayISO()}`));

  // Account filter changes totals; a transfer never changes spending.
  await page.goto(`/finance/spending?view=week&date=${WEEK_DATE}`);
  await expectTotal(page, "₹2,000");
  const totalBefore = await page.getByText("₹2,000", { exact: true }).count();
  insertTransfer(accountA, accountB);
  await page.reload();
  await expectTotal(page, "₹2,000");
  expect(await page.getByText("₹2,000", { exact: true }).count()).toBe(totalBefore);
  await expect(page.getByText("SpendTest transfer")).toHaveCount(0);

  await page.getByRole("link", { name: "SpendTest A", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`account=${accountA}`));
  await expectTotal(page, "₹1,700");
  await page.getByRole("link", { name: "SpendTest B", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`account=${accountB}`));
  await expectTotal(page, "₹300");
  await page.getByRole("link", { name: "All accounts", exact: true }).click();
  await expect(page).not.toHaveURL(/account=/);
  await expectTotal(page, "₹2,000");

  // Category select narrows the totals too.
  await page.getByLabel("Category").selectOption({ label: "Food" });
  await expect(page).toHaveURL(new RegExp(`category=${foodId}`));
  await expectTotal(page, "₹1,700");
  await page.getByLabel("Category").selectOption("");
  await expect(page).not.toHaveURL(/category=/);
  await expectTotal(page, "₹2,000");

  // The transfer also leaves the day total untouched.
  await page.goto(`/finance/spending?view=day&date=${TUESDAY}`);
  await expectTotal(page, "₹500");
});

test.describe("spending on mobile", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("spending views, navigation and filters fit 390px", async ({ page }) => {
    const { accountB } = seedSpending();

    await page.goto(`/finance/spending?view=week&date=${WEEK_DATE}`);
    await expect(page.getByRole("heading", { name: "Spending", level: 1 })).toBeVisible();
    await expectTotal(page, "₹2,000");
    await expectNoHorizontalOverflow(page);

    // Segmented control targets are at least 44px tall on mobile.
    const dayTab = viewLink(page, "Day");
    const box = await dayTab.boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
    await dayTab.tap();
    await expect(page).toHaveURL(new RegExp(`view=day.*date=${TUESDAY}`));
    await expectTotal(page, "₹500");
    await expectNoHorizontalOverflow(page);

    await page.getByRole("link", { name: "Previous day" }).tap();
    await expect(page).toHaveURL(new RegExp(`date=${MONDAY}`));
    await expectTotal(page, "₹1,500");
    await expect(page.getByText("SpendTest A lunch")).toBeVisible();
    await expectNoHorizontalOverflow(page);

    // Tap a week bar to open the day view.
    await viewLink(page, "Week").tap();
    await expect(page).toHaveURL(new RegExp(`view=week.*date=${MONDAY}`));
    await page.getByRole("link", { name: /10 Mar.*₹500/ }).tap();
    await expect(page).toHaveURL(new RegExp(`view=day.*date=${TUESDAY}`));
    await expectTotal(page, "₹500");

    // Month heatmap tap opens a day.
    await viewLink(page, "Month").tap();
    await expect(page).toHaveURL(new RegExp(`view=month.*date=${TUESDAY}`));
    await expectTotal(page, "₹6,200");
    await expectNoHorizontalOverflow(page);
    await page.getByRole("link", { name: /9 Mar 2026.*₹1,500/ }).tap();
    await expect(page).toHaveURL(new RegExp(`view=day.*date=${MONDAY}`));

    // Account filter chip changes the total.
    await viewLink(page, "Week").tap();
    await expect(page).toHaveURL(new RegExp(`view=week.*date=${MONDAY}`));
    await expectTotal(page, "₹2,000");
    await page.getByRole("link", { name: "SpendTest B", exact: true }).tap();
    await expect(page).toHaveURL(new RegExp(`account=${accountB}`));
    await expectTotal(page, "₹300");
    await expectNoHorizontalOverflow(page);
  });
});
