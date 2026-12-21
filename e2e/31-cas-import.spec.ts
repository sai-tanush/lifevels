import PDFDocument from "pdfkit";
import { test, expect } from "@playwright/test";
import { uniqueName, withE2eDb } from "./helpers";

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

function syntheticFolio(): string {
  const digits = String(10000000 + Math.floor(Math.random() * 89999999));
  return `${digits} / 01`;
}

function syntheticCas(
  tag: string,
  folio: string,
): { schemeA: string; schemeB: string; amfiA: string; amfiB: string; lines: string[] } {
  const schemeA = `Synthetic ${tag} Equity Fund - Direct Plan - Growth`;
  const schemeB = `Synthetic ${tag} Liquid Fund - Direct Plan - Growth`;
  const amfiBase = 400000 + Math.floor(Math.random() * 500000);
  const amfiA = String(amfiBase);
  const amfiB = String(amfiBase + 1);
  return {
    schemeA,
    schemeB,
    amfiA,
    amfiB,
    lines: [
      "Synthetic Mutual Fund",
      "Consolidated Account Statement as on 31-Mar-2025",
      "Investor Name: Synthetic E2E Investor",
      "Email Id: synthetic.e2e@example.test",
      "Mobile: 9000000003",
      "PAN: SYNTH0003C",
      "KYC Status: OK",
      `Folio No: ${folio}`,
      schemeA,
      "ISIN: INF000E04001",
      `AMFI: ${amfiA}`,
      "Date Transaction Amount (Rs.) Units Price (Rs.) Unit Balance",
      "05-Jan-2025 Purchase 5,000.00 20.000 250.00 20.000",
      "05-Feb-2025 SIP Purchase 2,500.00 10.000 250.00 30.000",
      "10-Mar-2025 Redemption 1,000.00 4.000 250.00 26.000",
      "Closing Unit Balance: 26.000",
      "NAV as on 31-Mar-2025: Rs. 260.0000",
      "Market Value: Rs. 6,760.00",
      schemeB,
      "ISIN: INF000E04002",
      `AMFI: ${amfiB}`,
      "Date Transaction Amount (Rs.) Units Price (Rs.) Unit Balance",
      "12-Jan-2025 Purchase 10,000.00 50.000 200.00 50.000",
      "Closing Unit Balance: 50.000",
      "NAV as on 31-Mar-2025: Rs. 210.0000",
      "Market Value: Rs. 10,500.00",
    ],
  };
}

function statValue(page: import("@playwright/test").Page, label: string) {
  return page.locator("dl > div", { hasText: label }).first();
}

test("CAS import previews, imports and dedupes on re-import", async ({ page }) => {
  const tag = uniqueName("E2E");
  const folio = syntheticFolio();
  const { schemeA, schemeB, amfiA, amfiB, lines } = syntheticCas(tag, folio);
  const password = "synthetic-pass";
  const pdf = await makeSyntheticPdf(lines, password);

  await page.goto("/finance/import");
  await expect(page.getByRole("heading", { name: "Import CSV", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Mutual fund statement" }).click();
  await expect(page).toHaveURL(/\/finance\/import\?tab=cas/);
  await expect(
    page.getByRole("heading", { name: "Mutual fund statement (CAS)", level: 2 }),
  ).toBeVisible();
  await expect(page.getByText(/password when you request it/i)).toBeVisible();

  const fileInput = page.locator('input[type="file"]');
  await fileInput.setInputFiles({
    name: "synthetic-cas.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });

  // Wrong password stays a calm inline error.
  await page.getByLabel("PDF password").fill("wrong-password");
  await page.getByRole("button", { name: "Read statement" }).click();
  await expect(page.locator("main").getByRole("alert")).toContainText(/password/i);

  await page.getByLabel("PDF password").fill(password);
  await page.getByRole("button", { name: "Read statement" }).click();
  await expect(page.getByRole("heading", { name: "Review statement" })).toBeVisible();

  await expect(statValue(page, "New schemes")).toContainText("2");
  await expect(statValue(page, "Matched schemes")).toContainText("0");
  await expect(statValue(page, "Transactions to add")).toContainText("4");
  await expect(statValue(page, "Duplicates skipped")).toContainText("0");
  await expect(page.getByText(schemeA)).toBeVisible();
  await expect(page.getByText(schemeB)).toBeVisible();
  await expect(page.getByText("3 transactions to add")).toBeVisible();
  await expect(page.getByText("1 transaction to add")).toBeVisible();
  await expect(page.getByText("₹6,760").first()).toBeVisible();

  await page.getByRole("button", { name: "Import 4 transactions" }).click();
  await expect(page.getByText("Statement imported.")).toBeVisible();
  await expect(page.getByText(/2 new schemes/).first()).toBeVisible();

  await page.getByRole("link", { name: "View investments" }).click();
  await expect(page.getByRole("heading", { name: "Investments", level: 1 })).toBeVisible();
  const rowA = page.locator("li", { hasText: schemeA }).first();
  await expect(rowA).toContainText("₹6,760");
  await expect(rowA).toContainText("Synthetic Mutual Fund");
  await expect(rowA).toContainText("Invested ₹6,500");
  await expect(page.locator("li", { hasText: schemeB }).first()).toContainText("₹10,500");

  // Re-importing the same statement only updates values and skips duplicates.
  await page.goto("/finance/import?tab=cas");
  await page.locator('input[type="file"]').setInputFiles({
    name: "synthetic-cas.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page.getByLabel("PDF password").fill(password);
  await page.getByRole("button", { name: "Read statement" }).click();
  await expect(page.getByRole("heading", { name: "Review statement" })).toBeVisible();
  await expect(statValue(page, "New schemes")).toContainText("0");
  await expect(statValue(page, "Matched schemes")).toContainText("2");
  await expect(statValue(page, "Transactions to add")).toContainText("0");
  await expect(statValue(page, "Duplicates skipped")).toContainText("4");
  await page.getByRole("button", { name: "Save values" }).click();
  await expect(page.getByText("Statement imported.")).toBeVisible();
  await expect(page.getByText(/4 duplicates skipped/).first()).toBeVisible();

  const counts = withE2eDb((sqlite) => {
    const holdings = sqlite
      .prepare("select id, name, platform, amfi_code from inv_holdings where name in (?, ?)")
      .all(schemeA, schemeB) as Array<{
      id: string;
      name: string;
      platform: string | null;
      amfi_code: string | null;
    }>;
    const ids = holdings.map((holding) => holding.id);
    const placeholders = ids.map(() => "?").join(",");
    const transfers = sqlite
      .prepare(
        `select count(*) as count from fin_transfers where (to_holding_id in (${placeholders}) or from_holding_id in (${placeholders})) and import_key is not null`,
      )
      .get(...ids, ...ids) as { count: number };
    const valuations = sqlite
      .prepare(
        `select count(*) as count from inv_valuations where holding_id in (${placeholders}) and date = ?`,
      )
      .get(...ids, "2025-03-31") as { count: number };
    return { holdings, transfers: transfers.count, valuations: valuations.count };
  });
  expect(counts.holdings).toHaveLength(2);
  expect(counts.holdings.every((holding) => holding.platform === "Synthetic Mutual Fund")).toBe(
    true,
  );
  expect(counts.holdings.map((holding) => holding.amfi_code).sort()).toEqual(
    [amfiA, amfiB].sort(),
  );
  expect(counts.transfers).toBe(4);
  expect(counts.valuations).toBe(2);

  // Optional AMFI NAV refresh is a separate switch, off by default.
  const toggle = page.getByRole("switch", { name: "Update fund values daily from AMFI" });
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await page.reload();
  const reloadedToggle = page.getByRole("switch", {
    name: "Update fund values daily from AMFI",
  });
  await expect(reloadedToggle).toHaveAttribute("aria-checked", "true");
  await reloadedToggle.click();
  await expect(reloadedToggle).toHaveAttribute("aria-checked", "false");
});

test("CAS import flow fits a narrow mobile screen", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const tag = uniqueName("Mobile");
  const folio = syntheticFolio();
  const { schemeA, lines } = syntheticCas(tag, folio);
  const pdf = await makeSyntheticPdf(lines, "synthetic-pass");

  await page.goto("/finance/import?tab=cas");
  await expect(
    page.getByRole("heading", { name: "Mutual fund statement (CAS)", level: 2 }),
  ).toBeVisible();
  const overflowUpload = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflowUpload).toBeLessThanOrEqual(1);

  await page.locator('input[type="file"]').setInputFiles({
    name: "synthetic-cas.pdf",
    mimeType: "application/pdf",
    buffer: pdf,
  });
  await page.getByLabel("PDF password").fill("synthetic-pass");
  await page.getByRole("button", { name: "Read statement" }).click();
  await expect(page.getByRole("heading", { name: "Review statement" })).toBeVisible();
  await expect(page.getByText(schemeA)).toBeVisible();
  await expect(statValue(page, "New schemes")).toContainText("2");
  await expect(statValue(page, "Transactions to add")).toContainText("4");
  const overflowPreview = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflowPreview).toBeLessThanOrEqual(1);
  await expect(page.getByRole("button", { name: "Import 4 transactions" })).toBeVisible();
});
