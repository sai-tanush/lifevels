import { test, expect, type Page } from "@playwright/test";
import { todayISO, uniqueName, withE2eDb } from "./helpers";

function insertAccount(name: string, openingPaise: number): string {
  const id = `acc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert into fin_accounts (id, name, type, opening_balance_paise, opening_date) values (?, ?, 'savings', ?, ?)",
      )
      .run(id, name, openingPaise, todayISO());
  });
  return id;
}

async function readNetWorthPaise(page: Page): Promise<number> {
  const tile = page.getByTestId("net-worth-tile");
  await expect(tile).toHaveAttribute("data-net-worth-paise", /^-?\d+$/);
  const raw = await tile.getAttribute("data-net-worth-paise");
  return Number(raw);
}

async function addHolding(
  page: Page,
  values: {
    name: string;
    typeLabel: string;
    customType?: string;
    platform?: string;
    invested?: string;
    value?: string;
  },
): Promise<void> {
  await page.getByRole("button", { name: "Add investment" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(values.name);
  await dialog.getByLabel("Type").selectOption({ label: values.typeLabel });
  if (values.customType) {
    await dialog.getByLabel("Custom type").fill(values.customType);
  }
  if (values.platform) await dialog.getByLabel("Platform").fill(values.platform);
  if (values.invested) await dialog.getByLabel("Already invested (₹)").fill(values.invested);
  if (values.value) await dialog.getByLabel("Current value (₹)").fill(values.value);
  await dialog.getByRole("button", { name: "Add investment" }).click();
  await expect(dialog).toBeHidden();
}

async function runInvestmentFlow(page: Page, tag: string): Promise<void> {
  const accountName = uniqueName(`${tag} Account`);
  insertAccount(accountName, 10_000_000);

  await page.goto("/finance");
  await expect(page.getByRole("heading", { name: "Finance", level: 1 })).toBeVisible();
  const baselineNetWorth = await readNetWorthPaise(page);

  const holdingName = uniqueName(`${tag} Index Fund`);
  await page.goto("/finance/investments");
  await expect(page.getByRole("heading", { name: "Investments", level: 1 })).toBeVisible();

  await addHolding(page, {
    name: holdingName,
    typeLabel: "Stocks",
    platform: "Zerodha",
    invested: "10000",
    value: "12000",
  });
  await expect(page.getByRole("link", { name: holdingName })).toBeVisible();

  // Add money from the account.
  await page.getByRole("link", { name: holdingName }).click();
  await expect(page.getByRole("heading", { name: holdingName, level: 1 })).toBeVisible();
  await expect(page.locator('a[href="/finance/investments"]').first()).toContainText("Investments");
  await page.getByRole("button", { name: "More actions" }).click();
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Archive" })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Delete investment" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Add money" }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Amount (₹)").fill("5000");
  await dialog.getByLabel("From").selectOption({ label: accountName });
  await dialog.getByLabel("Note").fill("Monthly top-up");
  await dialog.getByRole("button", { name: "Add money" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("Monthly top-up").first()).toBeVisible();

  // Update value.
  await page.getByRole("button", { name: "Update value" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Date")).toHaveValue(todayISO());
  await dialog.getByLabel("Value (₹)").fill("18000");
  await dialog.getByRole("button", { name: "Save value" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText("₹18,000").first()).toBeVisible();

  // Holdings list totals and gain.
  await page.goto("/finance/investments");
  await expect(page.getByRole("heading", { name: "Investments", level: 1 })).toBeVisible();
  const holdingRow = page.locator("li", { hasText: holdingName }).first();
  await expect(holdingRow).toContainText("₹18,000");
  await expect(holdingRow).toContainText("Invested ₹15,000");
  await expect(holdingRow).toContainText("+20%");

  // Net worth reflects the gain and the account transfer.
  await page.goto("/finance");
  await expect(page.getByRole("heading", { name: "Finance", level: 1 })).toBeVisible();
  const gainedNetWorth = await readNetWorthPaise(page);
  expect(gainedNetWorth).toBe(baselineNetWorth + 1_300_000);

  // Withdraw back to the account.
  await page.goto("/finance/investments");
  await page.getByRole("link", { name: holdingName }).click();
  await expect(page.getByRole("heading", { name: holdingName, level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Withdraw" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Amount (₹)").fill("2000");
  await dialog.getByLabel("To").selectOption({ label: accountName });
  await dialog.getByRole("button", { name: "Withdraw" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(`To ${accountName}`).first()).toBeVisible();
  await expect(page.getByText("₹13,000").first()).toBeVisible();

  // Add a holding with a custom type, then confirm the custom type is remembered.
  await page.goto("/finance/investments");
  const afterWithdrawRow = page.locator("li", { hasText: holdingName }).first();
  // The withdrawal was recorded after today's ₹18,000 value, so it lowers the value.
  await expect(afterWithdrawRow).toContainText("₹16,000");
  await expect(afterWithdrawRow).toContainText("Invested ₹13,000");
  await expect(afterWithdrawRow).toContainText("+23%");

  // Many contributions are capped at 12 with a Show more button.
  const holdingId = withE2eDb((sqlite) => {
    const row = sqlite
      .prepare("select id from inv_holdings where name = ? limit 1")
      .get(holdingName) as { id: string };
    const insert = sqlite.prepare(
      "insert into fin_transfers (id, date, amount_paise, to_holding_id, note) values (?, ?, ?, ?, ?)",
    );
    for (let index = 1; index <= 12; index += 1) {
      insert.run(
        `xtr-${Date.now().toString(36)}-${index}`,
        `2020-01-${String(index).padStart(2, "0")}`,
        10_000,
        row.id,
        `Older top-up ${index}`,
      );
    }
    return row.id;
  });
  await page.goto(`/finance/investments/${holdingId}`);
  await expect(page.getByRole("button", { name: "Show more" })).toBeVisible();
  await expect(page.getByText("Showing 12 of 15 · 3 more")).toBeVisible();
  await expect(page.getByText(/Older top-up 1$/)).toHaveCount(0);
  await page.getByRole("button", { name: "Show more" }).click();
  await expect(page.getByText(/Older top-up 1$/)).toBeVisible();
  await expect(page.getByText("Showing 12 of 15 · 3 more")).toHaveCount(0);
  await page.goto("/finance/investments");

  const customType = uniqueName(`${tag} P2P`);
  const customHoldingName = uniqueName(`${tag} Lending`);
  await addHolding(page, {
    name: customHoldingName,
    typeLabel: "Custom…",
    customType,
  });
  await expect(page.getByRole("link", { name: customHoldingName })).toBeVisible();
  await expect(page.getByRole("heading", { name: customType })).toBeVisible();

  await page.getByRole("button", { name: "Add investment" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel("Type").locator("option", { hasText: customType })).toHaveCount(1);
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toBeHidden();

  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test("add, fund, value, withdraw and custom type on desktop", async ({ page }) => {
  await runInvestmentFlow(page, "Desktop");
});

test.describe("mobile", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("add, fund, value, withdraw and custom type on mobile", async ({ page }) => {
    await runInvestmentFlow(page, "Mobile");
  });
});
