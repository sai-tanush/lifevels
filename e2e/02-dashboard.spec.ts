import { test, expect } from "@playwright/test";
import { plannerYear, todayISO, uniqueName } from "./helpers";

test("dashboard renders sections, checklist progress and navigation links", async ({ page }) => {
  // Normalise the theme step so the checklist always starts with it incomplete.
  await page.goto("/vision");
  const editVision = page.getByRole("button", { name: "Edit vision" });
  if (await editVision.isVisible().catch(() => false)) {
    await editVision.click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Year theme").fill("");
    await dialog.getByRole("button", { name: "Save vision" }).click();
    await expect(dialog).toBeHidden();
  }

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

  await expect(page.getByRole("heading", { name: "Today" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Habits" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Gym" })).toBeVisible();
  await expect(page.getByRole("heading", { name: `${plannerYear()} Goals` })).toBeVisible();
  await expect(page.getByText("Today's tasks")).toBeVisible();
  await expect(page.getByText("Net saved")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: `${todayISO().slice(0, 4)} in progress` }),
  ).toBeVisible();

  const checklist = page.getByRole("region", { name: "Getting started" });
  await expect(checklist).toBeVisible();
  const countText = await checklist.getByText(/\d+ of 5 done/).textContent();
  const before = Number(/\d+/.exec(countText ?? "")?.[0] ?? "0");

  const themeLink = checklist.getByRole("link", { name: /Set your \d{4} theme/ });
  await expect(themeLink).not.toContainText("Done");
  await themeLink.click();
  await expect(page).toHaveURL(/\/vision$/);

  const theme = uniqueName("Year theme");
  await page.getByRole("button", { name: /^(Set vision|Edit vision)$/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Year theme").fill(theme);
  await dialog.getByRole("button", { name: "Save vision" }).click();
  await expect(dialog).toBeHidden();

  await page.goto("/dashboard");
  const updatedChecklist = page.getByRole("region", { name: "Getting started" });
  await expect(updatedChecklist.getByText(`${before + 1} of 5 done`)).toBeVisible();
  await expect(
    updatedChecklist.getByRole("link", { name: /Set your \d{4} theme/ }),
  ).toContainText("Done");

  await page.getByRole("link", { name: "Open goals" }).click();
  await expect(page).toHaveURL(/\/goals$/);
  await expect(page.getByRole("heading", { name: "Goals", level: 1 })).toBeVisible();
});
