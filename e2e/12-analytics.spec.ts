import { test, expect } from "@playwright/test";
import { addDays, todayISO, waitForHydrated } from "./helpers";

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

  await page.goto("/analytics", { waitUntil: "networkidle" });
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
  const customLink = page.getByRole("link", { name: "Custom", exact: true });
  await expect(customLink).toBeVisible();
  await expect(async () => {
    if (new URL(page.url()).searchParams.get("range") !== "custom") {
      await customLink.click();
    }
    await expect
      .poll(() => new URL(page.url()).searchParams.get("range"), { timeout: 3_000 })
      .toBe("custom");
  }).toPass({ timeout: 25_000 });
  await expect(page.getByLabel("From", { exact: true })).toBeVisible();
  await page.getByLabel("From", { exact: true }).fill(from);
  await page.getByLabel("To", { exact: true }).fill(today);
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle" }),
    page.getByRole("button", { name: /Apply range/ }).click(),
  ]);
  await waitForHydrated(page);
  await expect
    .poll(() => {
      const params = new URL(page.url()).searchParams;
      return `${params.get("range")}|${params.get("from")}|${params.get("to")}`;
    })
    .toBe(`custom|${from}|${today}`);

  // Switch tabs client-side, waiting for each panel to finish loading so
  // server actions cannot pile up behind the next click.
  const nav = page.getByRole("navigation", { name: "Analytics sections" });
  const skeleton = page.locator('[aria-label="Loading analytics tab"]');
  await expect(skeleton).toHaveCount(0);
  for (const tab of TABS) {
    const link = nav.getByRole("link", { name: tab.label, exact: true });
    const alreadyActive = (await link.getAttribute("aria-current")) === "page";
    await link.click();
    if (!alreadyActive) {
      await expect
        .poll(() => new URL(page.url()).searchParams.get("tab") ?? "overview")
        .toBe(tab.key);
      await expect(link).toHaveAttribute("aria-current", "page");
      await expect(skeleton).toHaveCount(0);
    }
    await expect(page.getByText("Could not load this section.")).toHaveCount(0);
  }
  expect(pageErrors).toEqual([]);
});
