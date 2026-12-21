import { test, expect, type Page } from "@playwright/test";
import {
  addDays,
  createTracker,
  formatDateWithWeekday,
  resetTodayDailyEntry,
  todayISO,
  uniqueName,
} from "./helpers";

async function settleAction(page: Page, action: () => Promise<void>): Promise<void> {
  const responsePromise = page.waitForResponse((response) => response.request().method() === "POST");
  await action();
  const response = await responsePromise;
  await response.finished().catch(() => undefined);
}

test("daily page navigation, top 3, habit check-in, wins, mood/energy and journal persist", async ({
  page,
}) => {
  resetTodayDailyEntry();
  const habitName = uniqueName("Habit");
  await createTracker(page, { name: habitName, kind: "Done / yes-no" });

  const today = todayISO();
  const yesterday = addDays(today, -1);
  const top3 = uniqueName("Priority one");
  const winText = uniqueName("Big win");
  const journalText = `Journal entry ${uniqueName("note")}`;

  await page.goto("/daily");
  await expect(page).toHaveURL(new RegExp(`/daily/${today}$`));
  await expect(page.getByRole("heading", { name: formatDateWithWeekday(today), level: 1 })).toBeVisible();

  // Date navigation.
  await page.getByRole("link", { name: "Previous day" }).click();
  await expect(page).toHaveURL(new RegExp(`/daily/${yesterday}$`));
  await expect(
    page.getByRole("heading", { name: formatDateWithWeekday(yesterday), level: 1 }),
  ).toBeVisible();
  await page.locator("main").getByRole("link", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/daily/${today}$`));

  // Top 3 edit persists after reload.
  const priority = page.getByLabel("Top 3 priority 1");
  await priority.fill(top3);
  await priority.press("Tab");
  await expect(page.getByText("Saved", { exact: true }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Top 3 priority 1")).toHaveValue(top3);

  // Habit check-in persists after reload.
  const habit = page.getByRole("checkbox", { name: `Mark ${habitName} done` });
  await settleAction(page, () => habit.click());
  await expect(page.getByRole("checkbox", { name: `Undo ${habitName} for this day` })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("checkbox", { name: `Undo ${habitName} for this day` }),
  ).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Done today").first()).toBeVisible();

  // Win add and delete persist.
  const winInput = page.getByLabel("Add a win");
  await winInput.fill(winText);
  const winForm = winInput.locator("xpath=ancestor::form");
  await settleAction(page, () => winForm.getByRole("button", { name: "Add" }).click());
  await expect(page.getByText(winText, { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText(winText, { exact: true })).toBeVisible();
  await settleAction(page, () => page.getByRole("button", { name: `Remove win: ${winText}` }).click());
  await expect(page.getByText(winText, { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(winText, { exact: true })).toHaveCount(0);

  // Mood and energy persist.
  await settleAction(page, () => page.getByRole("button", { name: "Mood 4 of 5" }).click());
  await expect(page.getByRole("button", { name: "Mood 4 of 5" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await settleAction(page, () => page.getByRole("button", { name: "Energy 3 of 5" }).click());
  await expect(page.getByRole("button", { name: "Energy 3 of 5" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await page.reload();
  await expect(page.getByRole("button", { name: "Mood 4 of 5" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Energy 3 of 5" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // Journal autosaves and persists.
  const journal = page.getByLabel(`Journal for ${today}`);
  await journal.fill(journalText);
  await expect(page.getByRole("status").filter({ hasText: /^Saved$/ })).toBeVisible();
  await page.reload();
  await expect(page.getByLabel(`Journal for ${today}`)).toHaveValue(journalText);
});
