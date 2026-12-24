import { test, expect } from "@playwright/test";
import {
  addDays,
  createTracker,
  todayISO,
  uniqueName,
  waitForHydrated,
  withE2eDb,
} from "./helpers";

test("creates count, bool and duration trackers, logs entries and edits/deletes a log", async ({
  page,
}) => {
  const countName = uniqueName("Count Tracker");
  const boolName = uniqueName("Bool Tracker");
  const durationName = uniqueName("Duration Tracker");
  await createTracker(page, { name: countName, kind: "Count", unit: "reps", period: "Day" });
  await createTracker(page, { name: boolName, kind: "Done / yes-no" });
  await createTracker(page, {
    name: durationName,
    kind: "Duration",
    unit: "min",
    target: "30",
    period: "Week",
  });
  await expect(page.getByRole("link", { name: durationName, exact: true })).toBeVisible();

  // Duration tracker quick log on the hobbies card. The UI is optimistic, so
  // wait for the server action response before reloading.
  const durationInput = page.getByLabel(`${durationName} value for today`);
  await durationInput.fill("30");
  const durationLog = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().includes("/hobbies"),
  );
  await durationInput.locator("xpath=ancestor::form").getByRole("button", { name: "Log" }).click();
  await durationLog;
  await expect(durationInput).toHaveValue("");
  await page.reload();
  await waitForHydrated(page);
  const durationCard = page.locator("li", { hasText: durationName }).first();
  await expect(durationCard).toContainText("30 / 30 min");

  // Bool tracker check-in on the hobbies card (also optimistic).
  const boolCard = page.locator("li", { hasText: boolName }).first();
  const boolLog = page.waitForResponse(
    (response) => response.request().method() === "POST" && response.url().includes("/hobbies"),
  );
  await boolCard.getByRole("button", { name: "Log", exact: true }).click();
  await boolLog;
  await expect(boolCard.getByRole("button", { name: /Done today/ })).toBeVisible();
  await page.reload();
  await waitForHydrated(page);
  await expect(
    page
      .locator("li", { hasText: boolName })
      .first()
      .getByRole("button", { name: /Done today/ }),
  ).toBeVisible();

  // Count tracker detail: log yesterday and today, check streak and week progress.
  const today = todayISO();
  const yesterday = addDays(today, -1);
  await page.getByRole("link", { name: countName, exact: true }).click();
  await expect(page.getByRole("heading", { name: countName, level: 1 })).toBeVisible();

  const logForm = page.locator("form", { has: page.getByLabel("Value (reps)") });
  await page.getByLabel("Value (reps)").fill("10");
  await logForm.getByRole("button", { name: "Save log" }).click();
  await expect(page.getByText("Log saved.")).toBeVisible();
  await expect(page.getByText("1 day", { exact: true }).first()).toBeVisible();

  const history = page.locator("section", {
    has: page.getByRole("heading", { name: "History", exact: true }),
  });
  await expect(history.getByText("10 reps", { exact: true })).toBeVisible();

  // Backfill yesterday to extend the streak.
  await page.getByLabel("Date").fill(yesterday);
  await page.getByLabel("Value (reps)").fill("5");
  await page
    .locator("form", { has: page.getByLabel("Value (reps)") })
    .getByRole("button", { name: "Save log" })
    .click();
  await expect(page.getByText("2 entries, newest first.")).toBeVisible();
  await expect(page.getByText("2 days", { exact: true }).first()).toBeVisible();

  // Edit today's log.
  const todayRow = history.locator("li").first();
  await todayRow.getByRole("button", { name: "Edit" }).click();
  const editForm = history.locator("form", { has: page.getByLabel("Value (reps)") });
  await editForm.getByLabel("Value (reps)").fill("12");
  await editForm.getByRole("button", { name: "Save changes" }).click();
  await expect(history.getByText("12 reps", { exact: true })).toBeVisible();

  // Delete yesterday's log.
  const yesterdayRow = history.locator("li", { hasText: "5 reps" }).first();
  await yesterdayRow.getByRole("button", { name: "Delete" }).click();
  await yesterdayRow.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("1 entry, newest first.")).toBeVisible();

  // Hobbies overview shows the updated week total and streak.
  await page.goto("/hobbies");
  const card = page.locator("li", { hasText: countName }).first();
  await expect(card).toContainText("12 reps");
  await expect(card).toContainText("1 day streak");
});

test("badminton matches, win rate, edit and delete log", async ({ page }) => {
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        `insert or ignore into trackers (id, name, kind, unit, target_value, target_period)
         values ('e2e-badminton', 'Badminton', 'duration', 'min', 60, 'week')`,
      )
      .run();
  });
  await page.goto("/hobbies");
  await page.getByRole("link", { name: "Badminton", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Badminton", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Badminton record" })).toBeVisible();
  const record = page.locator("section", {
    has: page.getByRole("heading", { name: "Badminton record" }),
  });
  await expect(record.getByText("—", { exact: true }).first()).toBeVisible();

  // Log a session with 3 matches, 2 won.
  await page.getByLabel("Duration (min)").fill("60");
  await page.getByLabel("Matches played").fill("3");
  await page.getByLabel("Matches won").fill("2");
  await page.getByLabel("Intensity").selectOption("4");
  await page.getByLabel("Note").fill("Fixture session");
  await page.getByRole("button", { name: "Save log" }).click();
  await expect(page.getByText("Matches 2/3")).toBeVisible();
  await expect(record.getByText("67%", { exact: true })).toBeVisible();
  await expect(record.getByText("2 / 3 matches")).toBeVisible();
  await expect(record.getByText("4 / 5", { exact: true })).toBeVisible();

  // Edit the log to 4 of 4.
  const history = page.locator("section", {
    has: page.getByRole("heading", { name: "History", exact: true }),
  });
  const logRow = history.locator("li", { hasText: "Matches 2/3" }).first();
  await logRow.getByRole("button", { name: "Edit" }).click();
  const editForm = history.locator("form", { has: page.getByLabel("Matches played") });
  await editForm.getByLabel("Matches played").fill("4");
  await editForm.getByLabel("Matches won").fill("4");
  await editForm.getByRole("button", { name: "Save changes" }).click();
  await expect(page.getByText("Matches 4/4")).toBeVisible();
  await expect(record.getByText("100%", { exact: true })).toBeVisible();

  // Delete the log.
  const editedRow = history.locator("li", { hasText: "Matches 4/4" }).first();
  await editedRow.getByRole("button", { name: "Delete" }).click();
  await editedRow.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No logs yet. Add the first one above.")).toBeVisible();
  await expect(record.getByText("—", { exact: true }).first()).toBeVisible();
});

test.afterAll(() => {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from trackers where id = ?").run("e2e-badminton");
  });
});
