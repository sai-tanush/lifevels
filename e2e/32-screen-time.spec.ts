import { test, expect } from "@playwright/test";

test("screen-time template, quick log, limit state and analytics card", async ({ page }) => {
  await page.goto("/hobbies");
  await expect(page.getByRole("heading", { name: "Hobbies", level: 1 })).toBeVisible();

  const actionResponse = page.waitForResponse((response) => response.request().method() === "POST");
  await page.getByRole("button", { name: "Add screen-time trackers" }).click();
  const response = await actionResponse;
  await response.finished().catch(() => undefined);
  await page.reload();
  await expect(page.getByRole("link", { name: "YouTube", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Instagram", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Shorts & Reels", exact: true })).toBeVisible();

  const youtubeCard = page.locator("li", { hasText: "YouTube" }).first();
  await expect(youtubeCard).toContainText("Health");
  await expect(youtubeCard).toContainText("Not logged yet");

  await page.getByRole("button", { name: "Log today's screen time" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await expect(sheet).toContainText("Digital Wellbeing");
  await sheet.getByLabel("YouTube (min)").fill("30");
  await sheet.getByLabel("Instagram (min)").fill("20");
  await sheet.getByLabel("Shorts & Reels (videos)").fill("10");
  await sheet.getByRole("button", { name: "Save screen time" }).click();
  await expect(page.getByText("Screen time saved.")).toBeVisible();
  await expect(sheet).toBeHidden();

  await page.reload();
  await expect(youtubeCard).toContainText("30 / 60 min");
  await expect(youtubeCard).toContainText("Within limit");
  const instagramCard = page.locator("li", { hasText: "Instagram" }).first();
  await expect(instagramCard).toContainText("20 / 45 min");
  await expect(instagramCard).toContainText("Within limit");

  // Saving the same day replaces the value; going over shows the limit state.
  await page.getByRole("button", { name: "Log today's screen time" }).click();
  const secondSheet = page.getByRole("dialog");
  await expect(secondSheet).toBeVisible();
  await secondSheet.getByLabel("YouTube (min)").fill("75");
  await secondSheet.getByRole("button", { name: "Save screen time" }).click();
  await expect(page.getByText("Screen time saved.")).toBeVisible();
  await expect(secondSheet).toBeHidden();

  await page.reload();
  await expect(youtubeCard).toContainText("75 / 60 min");
  await expect(youtubeCard).toContainText("Over limit");

  // Analytics card shows the tracker, limit and days within limit.
  await page.goto("/analytics?tab=habits&range=week");
  const screenTimeSection = page.locator("section", {
    has: page.getByRole("heading", { name: "Screen time", exact: true }),
  });
  await expect(screenTimeSection).toBeVisible();
  await expect(screenTimeSection).toContainText("YouTube");
  await expect(screenTimeSection).toContainText("within limit");
  await expect(screenTimeSection).toContainText("Daily limit 60 min");
});
