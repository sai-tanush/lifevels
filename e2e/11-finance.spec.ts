import path from "node:path";
import { test, expect, type Page } from "@playwright/test";
import {
  isMobilePage,
  openQuickAddForm,
  resetCurrentMonthBudgets,
  transactionRow,
  uniqueName,
} from "./helpers";

/** Wait for the server action POST to finish before reloading or navigating away. */
async function settleAction(page: Page, action: () => Promise<void>): Promise<void> {
  const responsePromise = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await action();
  const response = await responsePromise;
  await response.finished().catch(() => undefined);
}

async function addQuickTransaction(
  page: Page,
  options: {
    amount: string;
    type: "Expense" | "Income";
    category?: string;
    note: string;
  },
): Promise<void> {
  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
  const form = await openQuickAddForm(page);
  if (options.type === "Income") {
    await form
      .getByRole("group", { name: "Transaction type" })
      .getByRole("button", { name: "Income" })
      .click();
  }
  await form.getByLabel("Amount (₹)").fill(options.amount);
  if (options.category) {
    await form
      .getByRole("group", { name: "Category" })
      .getByRole("button", { name: options.category, exact: true })
      .click();
  }
  await form.getByLabel("Note").fill(options.note);
  await settleAction(page, () =>
    form
      .getByRole("button", { name: options.type === "Income" ? "Add income" : "Add expense" })
      .click(),
  );
  await expect(transactionRow(page, options.note)).toBeVisible();
}

test("finance quick add with math, filters/search, edit and delete with undo", async ({ page }) => {
  const expenseNote = uniqueName("Lunch expense");
  const incomeNote = uniqueName("Salary income");

  // Quick math expression 120+80 = 200.
  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
  if (isMobilePage(page)) {
    // Sticky action bar opens the quick-add bottom sheet on mobile.
    await expect(page.getByRole("button", { name: "Add transaction" }).last()).toBeVisible();
  }
  let form = await openQuickAddForm(page);
  await form.getByLabel("Amount (₹)").fill("120+80");
  await expect(form.getByText("= ₹200.00")).toBeVisible();
  await form
    .getByRole("group", { name: "Category" })
    .getByRole("button", { name: "Food", exact: true })
    .click();
  await form.getByLabel("Note").fill(expenseNote);
  await settleAction(page, () => form.getByRole("button", { name: "Add expense" }).click());
  await expect(transactionRow(page, expenseNote)).toBeVisible();
  await page.reload();
  await expect(transactionRow(page, expenseNote)).toBeVisible();
  await expect(transactionRow(page, expenseNote)).toContainText("−₹200");

  // Add an income.
  form = await openQuickAddForm(page);
  await form
    .getByRole("group", { name: "Transaction type" })
    .getByRole("button", { name: "Income" })
    .click();
  await form.getByLabel("Amount (₹)").fill("5000");
  await form
    .getByRole("group", { name: "Category" })
    .getByRole("button", { name: "Salary", exact: true })
    .click();
  await form.getByLabel("Note").fill(incomeNote);
  await settleAction(page, () => form.getByRole("button", { name: "Add income" }).click());
  await expect(transactionRow(page, incomeNote)).toBeVisible();
  await page.reload();
  await expect(transactionRow(page, incomeNote)).toBeVisible();
  await expect(transactionRow(page, incomeNote)).toContainText("+₹5,000");

  // Type filter.
  await page.getByRole("button", { name: /Filter by type, currently/ }).click();
  await page.getByRole("menuitem", { name: "Income", exact: true }).click();
  await expect(page).toHaveURL(/type=income/);
  await expect(transactionRow(page, incomeNote)).toBeVisible();
  await expect(page.getByText(expenseNote, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: /Remove Type filter/ }).click();
  await expect(page).not.toHaveURL(/type=income/);

  // Search.
  await page.getByRole("button", { name: "Search transactions" }).click();
  await page.getByLabel("Search notes and accounts").fill(expenseNote);
  await expect(page).toHaveURL(/q=/);
  await expect(transactionRow(page, expenseNote)).toBeVisible();
  await expect(page.getByText(incomeNote, { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Close search" }).click();
  await expect(transactionRow(page, incomeNote)).toBeVisible();

  // Edit the expense.
  const editedNote = `${expenseNote} edited`;
  const expenseRow = transactionRow(page, expenseNote);
  if (isMobilePage(page)) {
    await expenseRow.getByRole("button").first().click();
  } else {
    await expenseRow.click();
  }
  const editForm = page.locator("form", { has: page.getByLabel("Amount in rupees") });
  await editForm.getByLabel("Note").fill(editedNote);
  await settleAction(page, () => editForm.getByRole("button", { name: "Save" }).click());
  await expect(transactionRow(page, editedNote)).toBeVisible();
  await page.reload();
  await expect(transactionRow(page, editedNote)).toBeVisible();

  // Delete with undo.
  const row = transactionRow(page, editedNote);
  await settleAction(page, () =>
    row.getByRole("button", { name: /^Delete .* transaction$/ }).click(),
  );
  await expect(page.getByText(editedNote, { exact: true })).toHaveCount(0);
  const toast = page.getByRole("status").filter({ hasText: "Transaction deleted" });
  await expect(toast).toBeVisible();
  await settleAction(page, () => toast.getByRole("button", { name: "Undo" }).click());
  await expect(transactionRow(page, editedNote)).toBeVisible();
  await page.waitForTimeout(500);
  await page.reload();
  await expect(transactionRow(page, editedNote)).toBeVisible();
});

test("budgets set and show over-budget state", async ({ page }) => {
  resetCurrentMonthBudgets();
  const note = uniqueName("Over budget food");
  await addQuickTransaction(page, { amount: "500", type: "Expense", category: "Food", note });

  await page.goto("/finance/budgets");
  await expect(page.getByRole("heading", { name: "Budgets", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add budget" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Category").selectOption({ label: "Food" });
  await dialog.getByLabel("Monthly limit (₹)").fill("100");
  await dialog.getByRole("button", { name: "Add budget" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(/Over by ₹/).first()).toBeVisible();
  const foodRow = page.locator("li", { hasText: "Food" }).filter({ hasText: "spent of" }).first();
  await expect(foodRow).toContainText("Over by ₹");
  await page.reload();
  await expect(foodRow).toContainText("Over by ₹");
});

test("savings goal and contribution", async ({ page }) => {
  const goalName = uniqueName("Savings Goal");
  await page.goto("/finance/savings");
  await expect(page.getByRole("heading", { name: "Savings goals", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "New goal" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Goal name").fill(goalName);
  await dialog.getByLabel("Target (₹)").fill("1000");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();

  const card = page.locator("li", { has: page.getByRole("heading", { name: goalName }) });
  await expect(card).toBeVisible();
  await card.getByRole("button", { name: "Add", exact: true }).click();
  const addDialog = page.getByRole("dialog");
  await expect(addDialog.getByRole("heading", { name: `Add to ${goalName}` })).toBeVisible();
  await addDialog.getByLabel("Amount (₹)").fill("250");
  await addDialog.getByRole("button", { name: "Add contribution" }).click();
  await expect(addDialog).toBeHidden();
  await expect(card).toContainText("₹250");
  await expect(card).toContainText("₹1,000");
  await expect(card).toContainText("25%");
  await page.reload();
  await expect(page.getByRole("heading", { name: goalName })).toBeVisible();
  await expect(
    page.locator("li", { has: page.getByRole("heading", { name: goalName }) }),
  ).toContainText("25%");
});

test("recurring item materializes a transaction", async ({ page }) => {
  const name = uniqueName("Recurring Rent");
  await page.goto("/finance/recurring");
  await expect(page.getByRole("heading", { name: "Recurring", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add recurring" }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(name);
  await dialog.getByLabel("Amount (₹)").fill("99");
  await dialog.getByLabel("Category").selectOption({ label: "Subscriptions" });
  await dialog.getByRole("button", { name: "Add recurring" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(name, { exact: true }).first()).toBeVisible();

  await page.goto("/finance/transactions?month=all");
  await expect(transactionRow(page, name)).toBeVisible();
});

test("CSV import of a fixture file", async ({ page }) => {
  await page.goto("/finance/import");
  await expect(page.getByRole("heading", { name: "Import", level: 1 })).toBeVisible();
  await page
    .locator('input[type="file"]')
    .setInputFiles(path.resolve(process.cwd(), "e2e/fixtures/transactions.csv"));
  await expect(page.getByText("3 of 3 rows ready")).toBeVisible();
  await page.getByRole("button", { name: "Import 3 transactions" }).click();
  await expect(
    // Other specs may have created accounts; the import goes to whichever is selected.
    page.getByText(/^Imported 3 transactions into .+ account\.$/),
  ).toBeVisible();
  await page.getByRole("link", { name: "View transactions" }).click();
  await expect(page).toHaveURL(/\/finance\/transactions\?month=all/);
  await page.getByRole("button", { name: "Search transactions" }).click();
  await page.getByLabel("Search notes and accounts").fill("Fixture Swiggy Lunch");
  await expect(transactionRow(page, "Fixture Swiggy Lunch")).toBeVisible();
});
