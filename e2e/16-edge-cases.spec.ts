import { test, expect } from "@playwright/test";
import { addDays, openQuickAddForm, todayISO, uniqueName } from "./helpers";

test("finance quick-add validation and 2-decimal paise rounding", async ({ page }) => {
  const note = uniqueName("Paise rounding");

  await page.goto("/finance/transactions");
  await expect(page.getByRole("heading", { name: "Transactions", level: 1 })).toBeVisible();
  const form = await openQuickAddForm(page);
  const amount = form.getByLabel("Amount (₹)");
  const submit = form.getByRole("button", { name: "Add expense" });

  // Empty amount is rejected with an inline error.
  await submit.click();
  await expect(form.getByRole("alert")).toContainText("Enter an amount first.");

  // Negative and zero amounts are rejected.
  await amount.fill("-5");
  await submit.click();
  await expect(form.getByRole("alert")).toContainText("Enter an amount first.");
  await amount.fill("0");
  await submit.click();
  await expect(form.getByRole("alert")).toContainText("Enter an amount first.");

  // Non-numeric input is stripped to an empty field and rejected.
  await amount.fill("abc");
  await expect(amount).toHaveValue("");
  await submit.click();
  await expect(form.getByRole("alert")).toContainText("Enter an amount first.");

  // ₹0.1 + ₹0.2 rounds to exactly 30 paise and previews with two decimals.
  await amount.fill("0.1+0.2");
  await expect(form.getByText("= ₹0.30")).toBeVisible();
  await form.getByLabel("Note").fill(note);
  await submit.click();
  await expect(page.getByText(note, { exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByText(note, { exact: true }).first()).toBeVisible();

  const response = await page.request.get("/api/export/json");
  expect(response.status()).toBe(200);
  const payload = (await response.json()) as {
    tables: Record<string, Array<Record<string, unknown>>>;
  };
  const row = (payload.tables.transactions ?? []).find((entry) => entry.note === note);
  expect(row?.amount_paise).toBe(30);
  expect(row?.type).toBe("expense");
});

test("CSV import rejects files over 5 MB", async ({ page }) => {
  await page.goto("/finance/import");
  await expect(page.getByRole("heading", { name: "Import CSV", level: 1 })).toBeVisible();

  const oversized = Buffer.alloc(5 * 1024 * 1024 + 1, "a");
  await page.locator('input[type="file"]').setInputFiles({
    name: "huge.csv",
    mimeType: "text/csv",
    buffer: oversized,
  });
  await expect(page.locator("main").getByRole("alert")).toContainText("larger than 5 MB");
  await expect(page.getByText("Map columns")).toHaveCount(0);
});

test("CSV import rejects non-CSV files", async ({ page }) => {
  await page.goto("/finance/import");
  await expect(page.getByRole("heading", { name: "Import CSV", level: 1 })).toBeVisible();

  await page.locator('input[type="file"]').setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("Date,Description,Amount\n2026-12-01,Coffee,-50\n", "utf8"),
  });
  await expect(page.locator("main").getByRole("alert")).toContainText(/CSV/i);
  await expect(page.getByText("1 of 1 rows ready")).toHaveCount(0);
});

test("XSS payloads in task title and journal render as text", async ({ page }) => {
  const taskPayload = '<img src=x onerror="window.__xss=1">XSS task';
  await page.goto("/tasks?view=today");
  await page.getByLabel("Quick add task").fill(taskPayload);
  await page.getByLabel("Quick add task").press("Enter");
  await expect(page.getByText(taskPayload, { exact: true })).toBeVisible();
  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss)).toBeUndefined();
  await page.reload();
  await expect(page.getByText(taskPayload, { exact: true })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss)).toBeUndefined();

  const journalPayload =
    '<script>window.__xss=2</script><img src=x onerror="window.__xss=3">journal';
  // Use a clean, unused day so prior specs' journal content cannot bleed in.
  const journalDate = addDays(todayISO(), 5);
  await page.goto(`/daily/${journalDate}`);
  await page.waitForLoadState("networkidle");
  const journal = page.getByLabel(`Journal for ${journalDate}`);
  await expect(journal).toHaveValue("");
  await journal.fill(journalPayload);
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(`Journal for ${journalDate}`)).toHaveValue(journalPayload);
  expect(await page.locator('img[src="x"]').count()).toBe(0);
  expect(await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss)).toBeUndefined();
});
