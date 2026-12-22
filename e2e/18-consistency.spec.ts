import { test, expect, type Locator, type Page } from "@playwright/test";
import {
  openQuickAddForm,
  resetCurrentMonthFinance,
  resetTodayGymProgress,
  transactionRow,
  uniqueName,
} from "./helpers";

function parseDisplayedPaise(text: string): number {
  const compact = text.replace(/\s/g, "").replace(/[₹,]/g, "");
  const negative = /^[-−]/.test(compact);
  const digits = compact.replace(/^[+−-]/, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(digits)) {
    throw new Error(`Could not parse money from "${text}"`);
  }
  const paise = Math.round(Number(digits) * 100);
  return negative ? -paise : paise;
}

function parseCount(text: string): number {
  const match = /(\d[\d,]*)/.exec(text);
  if (!match) throw new Error(`Could not parse number from "${text}"`);
  return Number(match[1].replace(/,/g, ""));
}

async function readTileValue(root: Page | Locator, label: string): Promise<string> {
  const labelNode = root.getByText(label, { exact: true }).first();
  await expect(labelNode).toBeVisible();
  const tile = labelNode.locator("xpath=..");
  const value = tile.locator("xpath=./div/span[1]");
  await expect(value).toBeVisible();
  return (await value.innerText()).trim();
}

async function addTransaction(
  page: Page,
  options: {
    amount: string;
    type: "Expense" | "Income";
    category: string;
    note: string;
  },
): Promise<void> {
  const form = await openQuickAddForm(page);
  await expect(form).toBeVisible();
  await form
    .getByRole("group", { name: "Transaction type" })
    .getByRole("button", { name: options.type, exact: true })
    .click();
  await form.getByLabel("Amount (₹)").fill(options.amount);
  await form
    .getByRole("group", { name: "Category" })
    .getByRole("button", { name: options.category, exact: true })
    .click();
  await form.getByLabel("Note").fill(options.note);
  await form
    .getByRole("button", { name: options.type === "Income" ? "Add income" : "Add expense" })
    .click();
  await expect(transactionRow(page, options.note)).toBeVisible();
}

async function readDashboardGymXp(page: Page): Promise<number> {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  const gymSection = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Gym", exact: true }) });
  await expect(gymSection).toBeVisible();
  const xpLine = gymSection.getByText(/XP total/).first();
  await expect(xpLine).toBeVisible();
  const text = await xpLine.innerText();
  const match = /([\d,]+)\s+XP total/.exec(text);
  if (!match) throw new Error(`Could not parse gym XP from "${text}"`);
  return Number(match[1].replace(/,/g, ""));
}

test("finance income, expenses, net and budget spent agree across every view", async ({ page }) => {
  resetCurrentMonthFinance();

  const incomeNote = uniqueName("Consistency salary");
  const expenseNotes = [
    uniqueName("Consistency food one"),
    uniqueName("Consistency food two"),
    uniqueName("Consistency food three"),
  ];

  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();

  await addTransaction(page, {
    amount: "50000",
    type: "Income",
    category: "Salary",
    note: incomeNote,
  });
  await addTransaction(page, {
    amount: "1200",
    type: "Expense",
    category: "Food",
    note: expenseNotes[0],
  });
  await addTransaction(page, {
    amount: "800",
    type: "Expense",
    category: "Food",
    note: expenseNotes[1],
  });
  await addTransaction(page, {
    amount: "500",
    type: "Expense",
    category: "Food",
    note: expenseNotes[2],
  });

  // Set a budget for the expense category.
  await page.goto("/finance/budgets");
  await expect(page.getByRole("heading", { name: "Budgets", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add budget" }).first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Category").selectOption({ label: "Food" });
  await dialog.getByLabel("Monthly limit (₹)").fill("2000");
  await dialog.getByRole("button", { name: "Add budget" }).click();
  await expect(dialog).toBeHidden();

  const foodBudgetRow = page
    .locator("li", { hasText: "Food" })
    .filter({ hasText: "spent of" })
    .first();
  await expect(foodBudgetRow).toContainText("₹2,500 spent of ₹2,000");
  const budgetLine = await foodBudgetRow.getByText(/spent of/).innerText();
  const budgetMatch = /(₹[\d,]+)\s+spent of\s+(₹[\d,]+)/.exec(budgetLine);
  expect(budgetMatch, `budget line: ${budgetLine}`).not.toBeNull();
  const budgetSpentPaise = parseDisplayedPaise(budgetMatch![1]);
  const budgetLimitPaise = parseDisplayedPaise(budgetMatch![2]);

  // Sum the displayed transaction rows in the current-month transactions view.
  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
  await page.reload();
  const tableRows = page.locator("table tbody tr:has(td)");
  await expect(tableRows).toHaveCount(4);

  let rowIncomePaise = 0;
  let rowExpensePaise = 0;
  for (const row of await tableRows.all()) {
    const amountText = await row.locator("td").nth(3).innerText();
    const paise = parseDisplayedPaise(amountText);
    if (paise > 0) rowIncomePaise += paise;
    else rowExpensePaise += -paise;
  }
  const rowNetPaise = rowIncomePaise - rowExpensePaise;

  expect(rowIncomePaise).toBe(5_000_000);
  expect(rowExpensePaise).toBe(250_000);
  expect(rowNetPaise).toBe(4_750_000);
  expect(budgetSpentPaise).toBe(rowExpensePaise);
  expect(budgetLimitPaise).toBe(200_000);

  // Finance overview.
  await page.goto("/finance");
  await expect(page.getByRole("heading", { name: "Finance", level: 1 })).toBeVisible();
  const overviewIncome = parseDisplayedPaise(await readTileValue(page, "Income"));
  const overviewExpense = parseDisplayedPaise(await readTileValue(page, "Expense"));
  const overviewNet = parseDisplayedPaise(await readTileValue(page, "Net saved"));
  expect(overviewIncome).toBe(rowIncomePaise);
  expect(overviewExpense).toBe(rowExpensePaise);
  expect(overviewNet).toBe(rowNetPaise);

  const budgetHealthRow = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Budget health" }) })
    .locator("li", { hasText: "Food" })
    .first();
  await expect(budgetHealthRow).toContainText("₹2,500 / ₹2,000");

  // Dashboard Finance section.
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  const financeSection = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Finance", exact: true }) });
  await expect(financeSection).toBeVisible();
  const dashboardIncome = parseDisplayedPaise(await readTileValue(financeSection, "Income"));
  const dashboardExpense = parseDisplayedPaise(await readTileValue(financeSection, "Spent"));
  const dashboardNet = parseDisplayedPaise(await readTileValue(financeSection, "Net saved"));
  expect(dashboardIncome).toBe(rowIncomePaise);
  expect(dashboardExpense).toBe(rowExpensePaise);
  expect(dashboardNet).toBe(rowNetPaise);

  // Analytics Finance tab, Month range.
  await page.goto("/analytics?range=month&tab=finance");
  await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Analytics sections" });
  await expect(nav.getByRole("link", { name: "Finance", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const analyticsIncome = parseDisplayedPaise(await readTileValue(page, "Income"));
  const analyticsExpense = parseDisplayedPaise(await readTileValue(page, "Expense"));
  const analyticsNet = parseDisplayedPaise(await readTileValue(page, "Net saved"));
  expect(analyticsIncome).toBe(rowIncomePaise);
  expect(analyticsExpense).toBe(rowExpensePaise);
  expect(analyticsNet).toBe(rowNetPaise);
});

test("workout XP gain matches gym XP change and analytics gym level", async ({ page }) => {
  resetTodayGymProgress();

  const baselineXp = await readDashboardGymXp(page);

  await page.goto("/gym/log");
  const awakening = page.getByRole("dialog", { name: "Hunter System awakening" });
  const awakeningShown = await awakening
    .waitFor({ state: "visible", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (awakeningShown) {
    await awakening.getByRole("button", { name: "Skip intro" }).click();
    await expect(awakening).toBeHidden();
  }

  await page.getByRole("button", { name: "Start Push" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Push-ups" })).toBeVisible();

  await page.locator("#set-reps").fill("10");
  await page.locator("#set-weight").fill("40");
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(page.getByText("10 × 40 kg").first()).toBeVisible();

  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Session Summary" })).toBeVisible();

  const xpGainedLabel = page.getByText("XP gained", { exact: true });
  await expect(xpGainedLabel).toBeVisible();
  const xpGainedText = await xpGainedLabel.locator("xpath=../span[2]").innerText();
  const xpGained = parseCount(xpGainedText);
  expect(xpGained).toBeGreaterThan(0);
  await expect(page.getByText(`+${xpGained} XP`).first()).toBeVisible();

  await page.goto("/gym/records");
  await expect(page.getByRole("heading", { name: "Records", level: 1 })).toBeVisible();
  const recordsXpLabel = page.getByText("Gym XP", { exact: true });
  await expect(recordsXpLabel).toBeVisible();
  const recordsXp = parseCount(
    await recordsXpLabel.locator("xpath=../span[2]").innerText(),
  );
  expect(recordsXp - baselineXp).toBe(xpGained);

  const recordsLevelLabel = page.getByText("Level / Rank", { exact: true });
  await expect(recordsLevelLabel).toBeVisible();
  const recordsLevelText = (await recordsLevelLabel.locator("xpath=../span[2]").innerText())
    .replace(/\s+/g, " ")
    .trim();

  const dashboardXp = await readDashboardGymXp(page);
  expect(dashboardXp).toBe(recordsXp);
  expect(dashboardXp - baselineXp).toBe(xpGained);

  await page.goto("/analytics?range=month&tab=gym");
  await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Analytics sections" });
  await expect(nav.getByRole("link", { name: "Gym", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  const analyticsLevelText = (await readTileValue(page, "Gym level")).replace(/\s+/g, " ").trim();
  expect(analyticsLevelText).toBe(recordsLevelText);
});
