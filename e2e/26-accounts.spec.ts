import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import {
  isMobilePage,
  openQuickAddForm,
  todayISO,
  transactionRow,
  uniqueName,
  withE2eDb,
} from "./helpers";

test("accounts, pockets, transfers, quick add and legacy assignment", async ({ page }) => {
  const stamp = Date.now().toString(36);
  const bankName = `HDFC ${stamp}`;
  const otherName = `ICICI ${stamp}`;
  const pocketName = "Friends group";
  const expenseNote = uniqueName("Pocket snack");
  const legacyLabel = `Legacy UPI ${stamp}`;
  const legacyNote = `Legacy lunch ${stamp}`;
  const today = todayISO();

  withE2eDb((sqlite) => {
    sqlite.prepare("delete from fin_transfers").run();
    sqlite
      .prepare(
        "update transactions set account_id = null, pocket_id = null where account_id is not null or pocket_id is not null",
      )
      .run();
    sqlite
      .prepare(
        "update recurring_transactions set account_id = null, pocket_id = null where account_id is not null or pocket_id is not null",
      )
      .run();
    sqlite.prepare("delete from fin_pockets").run();
    sqlite.prepare("delete from fin_accounts").run();
  });

  await page.goto("/finance/accounts");
  await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible();

  // Create two accounts.
  await page.getByRole("button", { name: "Add account" }).first().click();
  let dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(bankName);
  await dialog.getByLabel("Type").selectOption({ label: "Savings" });
  await dialog.getByLabel("Bank / institution").fill("HDFC Bank");
  await dialog.getByLabel("Opening balance (₹)").fill("10000");
  await dialog.getByRole("button", { name: "Add account" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole("link", { name: new RegExp(bankName) })).toBeVisible();

  await page.getByRole("button", { name: "Add account" }).first().click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(otherName);
  await dialog.getByLabel("Type").selectOption({ label: "Savings" });
  await dialog.getByLabel("Bank / institution").fill("ICICI Bank");
  await dialog.getByLabel("Opening balance (₹)").fill("0");
  await dialog.getByRole("button", { name: "Add account" }).click();
  await expect(dialog).toBeHidden();

  const bankLink = page.getByRole("link", { name: new RegExp(bankName) });
  await expect(bankLink).toContainText("₹10,000");
  await expect(page.getByRole("link", { name: new RegExp(otherName) })).toContainText("₹0");
  await expect(page.locator('[data-stat="in-accounts"]')).toContainText("₹10,000");
  await expect(page.locator('[data-stat="held-for-others"]')).toContainText("₹0");
  await expect(page.locator('[data-stat="yours"]')).toContainText("₹10,000");

  // Open the bank account and add a "Held for others" pocket.
  await bankLink.click();
  await expect(page.getByRole("heading", { name: bankName, level: 1 })).toBeVisible();
  await expect(page.locator("[data-balance]")).toContainText("₹10,000");
  await page.getByRole("button", { name: "Add part" }).first().click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(pocketName);
  await dialog.getByLabel("Ownership").selectOption({ label: "Held for others" });
  await dialog.getByLabel("Opening amount (₹)").fill("3000");
  await dialog.getByRole("button", { name: "Add part" }).click();
  await expect(dialog).toBeHidden();

  const pocketRow = page.locator("li", { hasText: pocketName }).first();
  await expect(pocketRow).toContainText("Held for others");
  await expect(pocketRow).toContainText("₹3,000");
  await expect(page.locator("li", { hasText: "Unassigned" }).first()).toContainText("₹7,000");
  await expect(page.locator('[data-stat="yours"]')).toContainText("₹7,000");
  await expect(page.locator('[data-stat="held-for-others"]')).toContainText("₹3,000");

  // Log an expense from the pocket through quick add.
  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
  const form = await openQuickAddForm(page);
  await form
    .getByRole("group", { name: "Account" })
    .getByRole("button", { name: bankName, exact: true })
    .click();
  await form.getByLabel("Part").selectOption({ label: pocketName });
  await form.getByLabel("Amount (₹)").fill("500");
  await form
    .getByRole("group", { name: "Category" })
    .getByRole("button", { name: "Food", exact: true })
    .click();
  await form.getByLabel("Note").fill(expenseNote);
  await form.getByRole("button", { name: "Add expense" }).click();
  await expect(transactionRow(page, expenseNote)).toBeVisible();

  // Balances and totals update on the accounts list.
  await page.goto("/finance/accounts");
  await expect(page.getByRole("link", { name: new RegExp(bankName) })).toContainText("₹9,500");
  await expect(page.locator('[data-stat="in-accounts"]')).toContainText("₹9,500");
  await expect(page.locator('[data-stat="held-for-others"]')).toContainText("₹2,500");
  await expect(page.locator('[data-stat="yours"]')).toContainText("₹7,000");

  await page.getByRole("link", { name: new RegExp(bankName) }).click();
  await expect(page.locator("[data-balance]")).toContainText("₹9,500");
  await expect(page.locator("li", { hasText: pocketName }).first()).toContainText("₹2,500");
  await expect(page.locator("li", { hasText: "Unassigned" }).first()).toContainText("₹7,000");
  await expect(page.locator('[data-stat="yours"]')).toContainText("₹7,000");
  await expect(page.locator('[data-stat="held-for-others"]')).toContainText("₹2,500");

  // Move money to the second account.
  await page.getByRole("button", { name: "Move money" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("To").selectOption({ label: otherName });
  await dialog.getByLabel("Amount (₹)").fill("1000");
  await dialog.getByLabel("Note").fill("Move to ICICI");
  await dialog.getByRole("button", { name: "Move money" }).click();
  await expect(dialog).toBeHidden();

  await expect(page.locator("[data-balance]")).toContainText("₹8,500");
  await expect(page.locator('[data-stat="yours"]')).toContainText("₹6,000");
  await expect(page.locator('[data-stat="held-for-others"]')).toContainText("₹2,500");
  await expect(page.getByText(`→ ${otherName}`)).toBeVisible();

  await page.goto("/finance/accounts");
  await expect(page.getByRole("link", { name: new RegExp(otherName) })).toContainText("₹1,000");
  await expect(page.locator('[data-stat="in-accounts"]')).toContainText("₹9,500");
  await expect(page.locator('[data-stat="yours"]')).toContainText("₹7,000");

  // Assign an unassigned legacy transaction label in one go.
  withE2eDb((sqlite) => {
    const insert = sqlite.prepare(
      "insert into transactions (id, date, amount_paise, type, account, note) values (?, ?, ?, ?, ?, ?)",
    );
    insert.run(randomUUID(), today, 12345, "expense", legacyLabel, legacyNote);
  });

  await page.goto("/finance/accounts");
  await expect(page.getByText(/\d+ transactions? ha(?:s|ve) no account/)).toBeVisible();
  await page.getByRole("button", { name: "Assign" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText(legacyLabel, { exact: true })).toBeVisible();
  await dialog
    .getByLabel(`Account for ${legacyLabel}`)
    .selectOption({ label: bankName });
  await dialog.getByRole("button", { name: "Assign" }).click();
  await expect(dialog).toBeHidden();

  const assignment = withE2eDb((sqlite) => {
    const row = sqlite
      .prepare("select account_id as accountId, account from transactions where note = ? limit 1")
      .get(legacyNote) as { accountId: string | null; account: string | null } | undefined;
    const bank = sqlite
      .prepare("select id from fin_accounts where name = ? limit 1")
      .get(bankName) as { id: string } | undefined;
    return { row, bank };
  });
  expect(assignment.row?.accountId).toBe(assignment.bank?.id);
  expect(assignment.row?.account).toBe(bankName);

  // Archive the second account from its detail page.
  await page.getByRole("link", { name: new RegExp(otherName) }).click();
  await expect(page.getByRole("heading", { name: otherName, level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText("Archived", { exact: true }).first()).toBeVisible();

  await page.goto("/finance/accounts");
  const archivedSummary = page.locator("summary", { hasText: "Archived (1)" });
  await expect(archivedSummary).toBeVisible();
  await archivedSummary.click();
  await expect(page.getByRole("link", { name: new RegExp(otherName) })).toBeVisible();

  if (isMobilePage(page)) {
    await page.setViewportSize({ width: 360, height: 800 });
    await page.goto("/finance/accounts");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
    await page.getByRole("link", { name: new RegExp(bankName) }).click();
    await expect(page.getByRole("heading", { name: bankName, level: 1 })).toBeVisible();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth))
      .toBe(true);
  }
});
