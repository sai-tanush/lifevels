import { test, expect } from "@playwright/test";
import { addDays, isMobilePage, openBodyLogForm, resetBodyMetrics, todayISO } from "./helpers";

test("body metrics log, upsert same day, targets and latest values", async ({ page }) => {
  resetBodyMetrics();
  const today = todayISO();
  await page.goto("/body");
  await expect(page.getByRole("heading", { name: "Body", level: 1 })).toBeVisible();
  if (isMobilePage(page)) {
    await expect(page.getByRole("button", { name: "Log metrics" }).first()).toBeVisible();
  } else {
    await expect(page.getByRole("heading", { name: "Log metrics" })).toBeVisible();
  }

  let logForm = await openBodyLogForm(page);
  // The mobile sheet and hidden desktop form share field ids, so select by name.
  await logForm.locator('input[name="weight"]').fill("72.5");
  await logForm.locator('input[name="sleepHours"]').fill("7.5");
  await logForm.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Entry saved" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Latest values" })).toBeVisible();
  await expect(page.getByText("72.5 kg", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("1 day logged, newest first.")).toBeVisible();

  // Upsert the same date: still one entry, latest weight updates.
  logForm = await openBodyLogForm(page);
  await logForm.locator('input[name="weight"]').fill("71");
  await logForm.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Entry saved" })).toBeVisible();
  await expect(page.getByText("1 day logged, newest first.")).toBeVisible();
  await expect(page.getByText("71 kg", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("72.5 kg", { exact: true })).toHaveCount(0);

  // Log an earlier day; latest value should stay today's.
  logForm = await openBodyLogForm(page);
  await logForm.locator('input[name="date"]').fill(addDays(today, -10));
  await logForm.locator('input[name="weight"]').fill("74");
  await logForm.getByRole("button", { name: "Save entry" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Entry saved" })).toBeVisible();
  await expect(page.getByText("2 days logged, newest first.")).toBeVisible();
  const latest = page.locator("section", {
    has: page.getByRole("heading", { name: "Latest values" }),
  });
  await expect(latest.getByText("71 kg", { exact: true })).toBeVisible();

  // Set a target and confirm the hint updates.
  await page.getByText("Set targets", { exact: true }).click();
  await page.getByLabel("Target weight (kg)").fill("68");
  await page.getByRole("button", { name: "Save targets" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Targets saved." })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Target 68 kg").first()).toBeVisible();
  await expect(page.getByLabel("Target weight (kg)")).toHaveValue("68");
  await expect(page).toHaveURL(/\/body$/);
});
