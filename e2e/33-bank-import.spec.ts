import { randomUUID } from "node:crypto";
import PDFDocument from "pdfkit";
import { test, expect } from "@playwright/test";
import { transactionRow, uniqueName, withE2eDb } from "./helpers";

async function makeSyntheticPdf(lines: string[], password: string): Promise<Buffer> {
  const document = new PDFDocument({
    size: [900, 1200],
    margin: 24,
    userPassword: password,
    ownerPassword: `${password}-owner`,
  });
  const chunks: Buffer[] = [];
  document.on("data", (chunk: Buffer) => chunks.push(Buffer.from(chunk)));
  const finished = new Promise<Buffer>((resolve, reject) => {
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);
  });
  document.fontSize(9);
  for (const line of lines) document.text(line);
  document.end();
  return finished;
}

function createAccount(options: {
  name: string;
  type: string;
  last4: string;
  openingBalancePaise: number;
  openingDate: string;
}): { id: string; name: string } {
  const id = `e2e-bank-${randomUUID()}`;
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        `insert into fin_accounts
          (id, name, type, institution, last4, opening_balance_paise, opening_date, color, archived, sort_order)
         values (?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
      )
      .run(
        id,
        options.name,
        options.type,
        "Synthetic Bank",
        options.last4,
        options.openingBalancePaise,
        options.openingDate,
        "blue",
      );
  });
  return { id, name: options.name };
}

function syntheticStatementLines(): string[] {
  return [
    "HDFC Bank Limited",
    "Statement of Account",
    "Synthetic E2E Account Holder",
    "Account No : 50100XXXXX4321",
    "Statement From : 01/11/2026 To : 30/11/2026",
    "Opening Balance: 50,000.00",
    "Date Narration Chq./Ref.No. Value Dt Withdrawal Amt. Deposit Amt. Closing Balance",
    "02/11/26 UPI-SWIGGY-swiggy@icici-1234567890 00000000000000 02/11/26 250.00 0.00 49,750.00",
    "05/11/26 NEFT-CRIDIC0000123-SYNTHETIC LABS SALARY-REF001 00000000000000 05/11/26 0.00 25,000.00 74,750.00",
    "08/11/26 UPI-UBER-uber@axis-9988776655 00000000000000 08/11/26 320.00 0.00 74,430.00",
    "10/11/26 IMPS-SELF TRANSFER TO 9876-REF7788 00000000000000 10/11/26 5,000.00 0.00 69,430.00",
    "Closing Balance: 69,430.00",
  ];
}

test("bank statement PDF imports transactions and transfers and dedupes on re-import", async ({
  page,
}) => {
  const tag = uniqueName("Bank");
  const hdfc = createAccount({
    name: `${tag} HDFC Savings`,
    type: "savings",
    last4: "4321",
    openingBalancePaise: 5_000_000,
    openingDate: "2026-11-01",
  });
  const sbi = createAccount({
    name: `${tag} SBI Savings`,
    type: "savings",
    last4: "9876",
    openingBalancePaise: 100_000,
    openingDate: "2026-11-01",
  });
  const password = "synthetic-bank-pass";
  const pdf = await makeSyntheticPdf(syntheticStatementLines(), password);

  await page.goto("/finance/import?tab=bank");
  await expect(page.getByRole("heading", { name: "Import bank statement", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Bank statement (PDF)", level: 2 })).toBeVisible();

  await page.getByLabel("Account").selectOption({ label: `${hdfc.name} · ending 4321` });
  await page.locator('input[type="file"]').setInputFiles({
    name: "synthetic-bank-statement.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });

  await page.getByLabel("PDF password").fill("wrong-password");
  await page.getByRole("button", { name: "Read statement" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(/password/i);

  await page.getByLabel("PDF password").fill(password);
  await page.getByRole("button", { name: "Read statement" }).click();
  await expect(page.getByRole("heading", { name: "Review statement" })).toBeVisible();

  await expect(
    page.getByText("3 new, 0 duplicates, 1 transfer, 0 unreadable lines"),
  ).toBeVisible();
  await expect(page.getByText(/Statement closing balance ₹69,430 vs Planvell ₹50,000/)).toBeVisible();
  await expect(page.getByLabel("Category for row 1").locator("option:checked")).toHaveText("Food");
  await expect(page.getByLabel("Category for row 2").locator("option:checked")).toHaveText(
    "Salary",
  );
  await expect(page.getByLabel("Category for row 3").locator("option:checked")).toHaveText(
    "Transport",
  );
  await expect(page.getByLabel("Type for row 4")).toHaveValue("transfer");
  await expect(
    page.getByLabel("Transfer account for row 4").locator("option:checked"),
  ).toContainText(sbi.name);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
  await expect(page.getByRole("button", { name: "Import 4 rows" })).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 900 });

  await page.getByRole("button", { name: "Import 4 rows" }).click();
  await expect(page.getByText("Statement imported.")).toBeVisible();
  await expect(page.getByText(/Imported 3 transactions and 1 transfer\./).first()).toBeVisible();
  await expect(page.getByText(/Balance is now ₹69,430\./).first()).toBeVisible();

  const dbState = withE2eDb((sqlite) => {
    const txns = sqlite
      .prepare(
        `select t.note, t.type, t.amount_paise, t.import_key, c.name as category
         from transactions t
         left join fin_categories c on c.id = t.category_id
         where t.account_id = ?
         order by t.date`,
      )
      .all(hdfc.id) as Array<{
      note: string | null;
      type: string;
      amount_paise: number;
      import_key: string | null;
      category: string | null;
    }>;
    const transfers = sqlite
      .prepare(
        `select amount_paise, date, import_key from fin_transfers
         where from_account_id = ? and to_account_id = ?`,
      )
      .all(hdfc.id, sbi.id) as Array<{
      amount_paise: number;
      date: string;
      import_key: string | null;
    }>;
    return { txns, transfers };
  });
  expect(dbState.txns).toHaveLength(3);
  expect(dbState.txns.every((txn) => Boolean(txn.import_key))).toBe(true);
  expect(dbState.txns.map((txn) => [txn.type, txn.amount_paise, txn.category])).toEqual([
    ["expense", 25_000, "Food"],
    ["income", 2_500_000, "Salary"],
    ["expense", 32_000, "Transport"],
  ]);
  expect(dbState.transfers).toHaveLength(1);
  expect(dbState.transfers[0]).toMatchObject({
    amount_paise: 500_000,
    date: "2026-11-10",
  });
  expect(Boolean(dbState.transfers[0].import_key)).toBe(true);

  await page.goto("/finance/accounts");
  const hdfcRow = page.locator("li", { hasText: hdfc.name }).first();
  await expect(hdfcRow).toContainText("₹69,430");
  const sbiRow = page.locator("li", { hasText: sbi.name }).first();
  await expect(sbiRow).toContainText("₹6,000");
  await expect(sbiRow).toContainText("ending 9876");

  await page.goto("/finance/transactions?month=all");
  await page.getByRole("button", { name: "Search transactions" }).click();
  await page.getByLabel("Search notes and accounts").fill("UPI-SWIGGY");
  await expect(transactionRow(page, "UPI-SWIGGY-swiggy@icici-1234567890")).toBeVisible();

  await page.goto("/finance/import?tab=bank");
  await page.getByLabel("Account").selectOption({ label: `${hdfc.name} · ending 4321` });
  await page.locator('input[type="file"]').setInputFiles({
    name: "synthetic-bank-statement.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page.getByLabel("PDF password").fill(password);
  await page.getByRole("button", { name: "Read statement" }).click();
  await expect(page.getByRole("heading", { name: "Review statement" })).toBeVisible();
  await expect(
    page.getByText("0 new, 4 duplicates, 0 transfers, 0 unreadable lines"),
  ).toBeVisible();
  await expect(page.getByText("Duplicate", { exact: true })).toHaveCount(4);
  await expect(page.getByRole("button", { name: "Import 0 rows" })).toBeDisabled();

  const countsAfter = withE2eDb((sqlite) => {
    const txns = sqlite
      .prepare("select count(*) as count from transactions where account_id = ?")
      .get(hdfc.id) as { count: number };
    const transfers = sqlite
      .prepare(
        "select count(*) as count from fin_transfers where from_account_id = ? and to_account_id = ?",
      )
      .get(hdfc.id, sbi.id) as { count: number };
    return { txns: txns.count, transfers: transfers.count };
  });
  expect(countsAfter).toEqual({ txns: 3, transfers: 1 });
});
