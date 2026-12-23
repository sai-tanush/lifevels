import { test, expect } from "@playwright/test";
import { addDays, todayISO } from "./helpers";

const RANGES = ["week", "month", "quarter", "year"] as const;
const TABS = [
  { key: "overview", label: "Overview" },
  { key: "goals", label: "Goals" },
  { key: "habits", label: "Habits & hobbies" },
  { key: "body", label: "Body" },
  { key: "learning", label: "Learning" },
  { key: "finance", label: "Finance" },
  { key: "gym", label: "Gym" },
  { key: "mood", label: "Mood" },
] as const;

for (const range of RANGES) {
  test(`analytics renders every tab for ${range}`, async ({ page }) => {
    const pageErrors: string[] = [];
    page.on("pageerror", (error) => pageErrors.push(error.message));

    for (const tab of TABS) {
      const response = await page.goto(`/analytics?range=${range}&tab=${tab.key}`);
      expect(response?.status(), `${range}/${tab.key} status`).toBe(200);
      await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
      const nav = page.getByRole("navigation", { name: "Analytics sections" });
      await expect(nav.getByRole("link", { name: tab.label, exact: true })).toHaveAttribute(
        "aria-current",
        "page",
      );
      await expect(page.getByText("Could not load this section.")).toHaveCount(0);
      await expect(page.locator("main")).not.toContainText("Application error");
    }
    expect(pageErrors).toEqual([]);
  });
}

test("analytics custom range works and tabs switch", async ({ page }) => {
  const today = todayISO();
  const from = addDays(today, -6);
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
  await page.getByRole("link", { name: "Custom", exact: true }).click();
  await expect(page).toHaveURL(/range=custom/);
  await page.getByLabel("From", { exact: true }).fill(from);
  await page.getByLabel("To", { exact: true }).fill(today);
  await page.getByRole("button", { name: /Apply range/ }).click();
  await expect(page).toHaveURL(new RegExp(`range=custom.*from=${from}.*to=${today}`));

  // Switch tabs client-side and make sure each loads without error.
  const nav = page.getByRole("navigation", { name: "Analytics sections" });
  for (const tab of TABS) {
    const link = nav.getByRole("link", { name: tab.label, exact: true });
    const alreadyActive = (await link.getAttribute("aria-current")) === "page";
    await link.click();
    if (!alreadyActive) {
      await expect(page).toHaveURL(new RegExp(`[?&]tab=${tab.key}(?:&|$)`));
    }
    await expect(link).toHaveAttribute("aria-current", "page");
    await expect(page.getByText("Could not load this section.")).toHaveCount(0);
  }
  expect(pageErrors).toEqual([]);
});
