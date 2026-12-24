import { test, expect, type Page } from "@playwright/test";
import { openQuickAddForm, transactionRow, uniqueName, withE2eDb } from "./helpers";

async function settleAction(page: Page, action: () => Promise<void>): Promise<void> {
  const responsePromise = page.waitForResponse(
    (response) => response.request().method() === "POST",
  );
  await action();
  const response = await responsePromise;
  await response.finished().catch(() => undefined);
}

test("quick add rejects bad amounts with friendly messages and saves grouped rupees", async ({
  page,
}) => {
  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();

  const form = await openQuickAddForm(page);
  const amount = form.getByLabel("Amount (₹)");
  const submit = form.getByRole("button", { name: "Add expense" });

  await amount.fill("1e9");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText("Enter a valid amount, numbers only.");

  await amount.fill("-500");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText("Amount can't be negative.");

  await amount.fill("abc");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText("Enter a valid amount, numbers only.");

  await amount.fill("250.555");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText("Use at most 2 decimal places.");

  await amount.fill("99999999999999");
  await submit.click();
  await expect(form.getByRole("alert")).toHaveText("That amount is too large.");

  const note = uniqueName("Grouped amount");
  await amount.fill("1,50,000");
  await form.getByLabel("Note").fill(note);
  await settleAction(page, () => submit.click());

  const row = transactionRow(page, note);
  await expect(row).toBeVisible();
  await expect(row).toContainText("₹1,50,000");
  await page.reload();
  await expect(transactionRow(page, note)).toContainText("₹1,50,000");

  const decimalNote = uniqueName("Decimal amount");
  await amount.fill("250.55");
  await form.getByLabel("Note").fill(decimalNote);
  await settleAction(page, () => submit.click());

  const decimalRow = transactionRow(page, decimalNote);
  await expect(decimalRow).toBeVisible();
  await expect(decimalRow).toContainText("₹250.55");
  await page.reload();
  await expect(transactionRow(page, decimalNote)).toContainText("₹250.55");
  const stored = withE2eDb((sqlite) =>
    sqlite.prepare("select amount_paise from transactions where note = ?").get(decimalNote),
  ) as { amount_paise: number } | undefined;
  expect(stored?.amount_paise).toBe(25055);
});
