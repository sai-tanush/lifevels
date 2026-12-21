import { test, expect } from "@playwright/test";
import { formatDateWithWeekday, todayISO } from "./helpers";

test("calendar year navigation and day links", async ({ page }) => {
  const today = todayISO();
  const year = Number(today.slice(0, 4));

  await page.goto("/calendar");
  await expect(page.getByRole("heading", { name: "Calendar", level: 1 })).toBeVisible();

  await page.getByRole("link", { name: `Next year (${year + 1})` }).click();
  await expect(page).toHaveURL(new RegExp(`/calendar\\?year=${year + 1}$`));
  await expect(page.getByRole("link", { name: `Previous year (${year})` })).toBeVisible();
  await expect(page.getByRole("heading", { name: `December ${year + 1}` })).toBeVisible();

  await page.getByRole("link", { name: `Previous year (${year})` }).click();
  await expect(page).toHaveURL(new RegExp(`/calendar\\?year=${year}$`));
  await expect(page.getByRole("heading", { name: `December ${year}` })).toBeVisible();

  const day = `${year}-12-15`;
  const december = page.getByRole("region", { name: `December ${year}` });
  const dayLink = december.getByRole("link", {
    name: new RegExp(formatDateWithWeekday(day).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")),
  });
  await expect(dayLink).toBeVisible();
  await dayLink.click();
  await expect(page).toHaveURL(new RegExp(`/daily/${day}$`));
  await expect(page.getByRole("heading", { name: formatDateWithWeekday(day), level: 1 })).toBeVisible();
});
