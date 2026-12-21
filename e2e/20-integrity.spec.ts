import { test, expect, type Page } from "@playwright/test";
import {
  createTracker,
  getGoalIdByTitle,
  openLearningLogger,
  openQuickAddForm,
  plannerYear,
  todayISO,
  transactionRow,
  uniqueName,
  withE2eDb,
} from "./helpers";

const ANALYTICS_TABS = [
  "overview",
  "goals",
  "habits",
  "body",
  "learning",
  "finance",
  "gym",
  "mood",
] as const;

const CORE_PAGES: Array<{ path: string; heading: string }> = [
  { path: "/hobbies", heading: "Hobbies" },
  { path: "/goals", heading: "Goals" },
  { path: "/learning", heading: "Learning" },
  { path: "/finance", heading: "Finance" },
  { path: "/finance/budgets", heading: "Budgets" },
  { path: "/dashboard", heading: "Dashboard" },
];

async function expectHealthyPage(page: Page, path: string, heading?: string): Promise<void> {
  const response = await page.goto(path);
  expect(response?.status() ?? 200, `status for ${path}`).toBeLessThan(400);
  const body = page.locator("body");
  await expect(body, `error text on ${path}`).not.toContainText("Application error");
  await expect(body, `error text on ${path}`).not.toContainText("This page could not be found");
  await expect(body, `error text on ${path}`).not.toContainText("Internal Server Error");
  await expect(body, `NaN text on ${path}`).not.toContainText("NaN");
  if (heading) {
    await expect(page.getByRole("heading", { name: heading, level: 1 })).toBeVisible();
  }
}

async function expectGymLevelComputes(page: Page): Promise<void> {
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  const gymSection = page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: "Gym", exact: true }) });
  await expect(gymSection).toBeVisible();
  const text = (await gymSection.innerText()).replace(/,/g, "");
  const levelMatch = /Lv (-?\d+)/.exec(text);
  expect(levelMatch, `level text: ${text}`).not.toBeNull();
  expect(Number(levelMatch![1])).toBeGreaterThanOrEqual(1);
  const xpMatch = /(-?\d+)\s+XP total/.exec(text);
  expect(xpMatch, `xp text: ${text}`).not.toBeNull();
  expect(Number.isFinite(Number(xpMatch![1]))).toBe(true);
  await expect(page.locator("body")).not.toContainText("NaN");
}

async function expectAllPagesHealthy(page: Page): Promise<void> {
  for (const target of CORE_PAGES) {
    await expectHealthyPage(page, target.path, target.heading);
  }
  for (const tab of ANALYTICS_TABS) {
    await expectHealthyPage(page, `/analytics?range=month&tab=${tab}`);
    await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Could not load this section");
  }
  await expectGymLevelComputes(page);
}

function queryOne<T>(sql: string, ...params: unknown[]): T | undefined {
  return withE2eDb((sqlite) => sqlite.prepare(sql).get(...params) as T | undefined);
}

function queryAll<T>(sql: string, ...params: unknown[]): T[] {
  return withE2eDb((sqlite) => sqlite.prepare(sql).all(...params) as T[]);
}

test("deleting a tracker with logs and a bound goal leaves every page healthy", async ({ page }) => {
  const trackerName = uniqueName("Delete Tracker");
  const goalTitle = uniqueName("Delete Tracker Goal");
  const today = todayISO();

  await createTracker(page, {
    name: trackerName,
    kind: "Count",
    unit: "pages",
    target: "10",
    period: "Day",
  });
  await page.getByRole("link", { name: trackerName, exact: true }).click();
  await expect(page.getByRole("heading", { name: trackerName, level: 1 })).toBeVisible();
  await page.getByLabel("Value (pages)").fill("7");
  await page.getByRole("button", { name: "Save log" }).click();
  await expect(page.getByText("1 entry, newest first.")).toBeVisible();

  const trackerId = queryOne<{ id: string }>("select id from trackers where name = ?", trackerName)!
    .id;

  await page.goto("/goals");
  await page.getByRole("button", { name: "New goal" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(goalTitle);
  await dialog.getByLabel("Level").selectOption("year");
  await dialog.getByLabel("Period start").fill(today);
  await dialog.getByLabel("Period end").fill(`${plannerYear()}-12-31`);
  await dialog
    .getByLabel("Track automatically from")
    .selectOption({ label: `${trackerName} (pages)` });
  await dialog.getByLabel("Target value").fill("100");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();
  const goalId = getGoalIdByTitle(goalTitle);

  await page.goto("/hobbies");
  await page.getByRole("link", { name: trackerName, exact: true }).click();
  await page.getByText("Edit tracker", { exact: true }).click();
  await page.getByRole("button", { name: "Delete tracker" }).click();
  await page.getByRole("button", { name: "Delete tracker" }).click();
  await expect(page).toHaveURL(/\/hobbies$/);
  await expect(page.getByRole("link", { name: trackerName, exact: true })).toHaveCount(0);

  expect(queryOne("select id from trackers where id = ?", trackerId)).toBeUndefined();
  expect(
    queryAll("select id from tracker_logs where tracker_id = ?", trackerId),
  ).toHaveLength(0);
  const goalRow = queryOne<{ id: string; metric_source: string | null }>(
    "select id, metric_source from goals where id = ?",
    goalId,
  );
  // The goal is kept and its tracker metric source is left pointing at the deleted tracker id.
  expect(goalRow?.metric_source).toBe(`tracker.${trackerId}.sum`);

  await expectHealthyPage(page, "/goals");
  const goalListItem = page.locator("li", { hasText: goalTitle });
  await expect(goalListItem.getByText("Source deleted. Choose a new source")).toBeVisible();

  await expectHealthyPage(page, `/goals/${goalId}`);
  await expect(page.getByRole("heading", { name: goalTitle, level: 1 })).toBeVisible();
  await expect(page.getByText("0 pages / 100 pages")).toBeVisible();
  await expect(page.getByText("Tracker total").first()).toBeVisible();
  await expect(page.getByText("Source deleted. Choose a new source")).toBeVisible();

  await page.getByRole("button", { name: "Choose source" }).click();
  const editDialog = page.getByRole("dialog");
  await expect(editDialog).toBeVisible();
  const metricSelect = editDialog.getByLabel("Track automatically from");
  await expect(metricSelect).toHaveValue(`tracker.${trackerId}.sum`);
  await expect(metricSelect).toBeFocused();
  await expect(
    metricSelect.locator("option", { hasText: "Source deleted — choose a new source" }),
  ).toBeAttached();
  await page.keyboard.press("Escape");
  await expect(editDialog).toBeHidden();

  await expectAllPagesHealthy(page);
});

test("deleting a learning field cascades items and sessions and leaves every page healthy", async ({
  page,
}) => {
  const fieldName = uniqueName("Delete Field");
  const itemTitle = uniqueName("Delete Field Item");

  await page.goto("/learning");
  await page.getByRole("button", { name: /Add a field|New field/ }).first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(fieldName);
  await dialog.getByRole("button", { name: "Add field" }).click();
  await expect(dialog).toBeHidden();

  await page.getByRole("link", { name: new RegExp(fieldName) }).first().click();
  await expect(page.getByRole("heading", { name: fieldName, level: 1 })).toBeVisible();
  await page.getByLabel("Title").fill(itemTitle);
  await page.getByLabel("Type").selectOption("book");
  await page.getByRole("button", { name: "Add item" }).click();
  await expect(page.getByRole("heading", { name: itemTitle, level: 4 })).toBeVisible();

  const logger = await openLearningLogger(page);
  await logger.getByText("Log manually", { exact: true }).click();
  await logger.getByLabel("Item (optional)", { exact: true }).selectOption({ label: itemTitle });
  await logger.getByLabel("Minutes", { exact: true }).fill("45");
  await logger.getByRole("button", { name: "Save session" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Logged 45 min." })).toBeVisible();

  const fieldId = queryOne<{ id: string }>(
    "select id from learning_fields where name = ?",
    fieldName,
  )!.id;
  expect(
    queryAll("select id from learning_items where field_id = ?", fieldId),
  ).toHaveLength(1);
  expect(
    queryAll("select id from learning_sessions where field_id = ?", fieldId),
  ).toHaveLength(1);

  await page.getByText("Edit field", { exact: true }).click();
  await page.getByRole("button", { name: "Delete field" }).click();
  await page.getByRole("button", { name: "Delete field" }).click();
  await expect(page).toHaveURL(/\/learning$/);
  await expect(page.getByRole("link", { name: new RegExp(fieldName) })).toHaveCount(0);

  expect(queryOne("select id from learning_fields where id = ?", fieldId)).toBeUndefined();
  expect(
    queryAll("select id from learning_items where field_id = ?", fieldId),
  ).toHaveLength(0);
  expect(
    queryAll("select id from learning_sessions where field_id = ?", fieldId),
  ).toHaveLength(0);

  await expectAllPagesHealthy(page);
});

test("deleting a finance category uncategorizes transactions and cascades its budget", async ({
  page,
}) => {
  const categoryName = uniqueName("Delete Category");
  const note = uniqueName("Delete Category expense");

  await page.goto("/finance/categories");
  await page.getByRole("button", { name: "New category" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Name").fill(categoryName);
  await dialog.getByRole("button", { name: "Add category" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByLabel(`${categoryName} name`)).toBeVisible();

  const categoryId = queryOne<{ id: string }>(
    "select id from fin_categories where name = ? and type = 'expense'",
    categoryName,
  )!.id;

  await page.goto("/finance/transactions");
  const form = await openQuickAddForm(page);
  await form.getByLabel("Amount (₹)").fill("300");
  await form
    .getByRole("group", { name: "Category" })
    .getByRole("button", { name: categoryName, exact: true })
    .click();
  await form.getByLabel("Note").fill(note);
  await form.getByRole("button", { name: "Add expense" }).click();
  await expect(transactionRow(page, note)).toBeVisible();

  await page.goto("/finance/budgets");
  await page.getByRole("button", { name: "Add budget" }).first().click();
  dialog = page.getByRole("dialog");
  await dialog.getByLabel("Category").selectOption({ label: categoryName });
  await dialog.getByLabel("Monthly limit (₹)").fill("500");
  await dialog.getByRole("button", { name: "Add budget" }).click();
  await expect(dialog).toBeHidden();
  const budgetRow = page
    .locator("li", { hasText: categoryName })
    .filter({ hasText: "spent of" })
    .first();
  await expect(budgetRow).toBeVisible();

  await page.goto("/finance/categories");
  await page.getByRole("button", { name: `Delete ${categoryName}` }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByLabel(`${categoryName} name`)).toHaveCount(0);

  expect(queryOne("select id from fin_categories where id = ?", categoryId)).toBeUndefined();
  expect(
    queryAll("select id from budgets where category_id = ?", categoryId),
  ).toHaveLength(0);
  const txRow = queryOne<{ category_id: string | null }>(
    "select category_id from transactions where note = ?",
    note,
  );
  expect(txRow).toBeDefined();
  expect(txRow?.category_id).toBeNull();

  await expectHealthyPage(page, "/finance/transactions");
  await expect(transactionRow(page, note)).toBeVisible();
  await expectHealthyPage(page, "/finance/budgets");
  await expect(
    page.locator("li", { hasText: categoryName }).filter({ hasText: "spent of" }),
  ).toHaveCount(0);

  await expectAllPagesHealthy(page);
});

test("deleting a parent goal cascades its children and leaves every page healthy", async ({
  page,
}) => {
  const parentTitle = uniqueName("Delete Parent Goal");
  const firstChild = uniqueName("Delete Child A");
  const secondChild = uniqueName("Delete Child B");

  await page.goto("/goals");
  await page.getByRole("button", { name: "New goal" }).click();
  let dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill(parentTitle);
  await dialog.getByLabel("Level").selectOption("year");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();
  const parentId = getGoalIdByTitle(parentTitle);

  await page.getByRole("link", { name: new RegExp(parentTitle) }).click();
  await expect(page.getByRole("heading", { name: parentTitle, level: 1 })).toBeVisible();
  for (const [title, progress] of [
    [firstChild, "40"],
    [secondChild, "60"],
  ]) {
    await page.getByRole("button", { name: "Add quarter goal" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Title").fill(title);
    await dialog.getByLabel("Manual progress (%)").fill(progress);
    await dialog.getByRole("button", { name: "Add sub-goal" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  }
  const firstChildId = getGoalIdByTitle(firstChild);
  const secondChildId = getGoalIdByTitle(secondChild);
  await expect(
    page.getByRole("progressbar", { name: `${parentTitle} progress` }),
  ).toHaveAttribute("aria-valuenow", "50");

  await page.getByRole("button", { name: "Delete goal" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page).toHaveURL(/\/goals$/);
  await expect(page.getByRole("link", { name: new RegExp(parentTitle) })).toHaveCount(0);
  await expect(page.getByRole("link", { name: new RegExp(firstChild) })).toHaveCount(0);
  await expect(page.getByRole("link", { name: new RegExp(secondChild) })).toHaveCount(0);

  for (const id of [parentId, firstChildId, secondChildId]) {
    expect(queryOne("select id from goals where id = ?", id)).toBeUndefined();
  }

  await expectAllPagesHealthy(page);
});

test("deleting a tracker log or a workout keeps gym level computation healthy", async ({
  page,
}) => {
  const trackerName = uniqueName("XP Delete Tracker");
  const today = todayISO();

  await createTracker(page, {
    name: trackerName,
    kind: "Count",
    unit: "reps",
    target: "5",
    period: "Day",
  });
  await page.getByRole("link", { name: trackerName, exact: true }).click();
  await expect(page.getByRole("heading", { name: trackerName, level: 1 })).toBeVisible();
  await page.getByLabel("Date").fill(today);
  await page.getByLabel("Value (reps)").fill("5");
  await page.getByRole("button", { name: "Save log" }).click();
  await expect(page.getByText("1 entry, newest first.")).toBeVisible();

  const history = page.locator("section", {
    has: page.getByRole("heading", { name: "History", exact: true }),
  });
  const logRow = history.locator("li").first();
  await logRow.getByRole("button", { name: "Delete" }).click();
  await logRow.getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No logs yet. Add the first one above.")).toBeVisible();

  await expectHealthyPage(page, "/gym");
  await expectGymLevelComputes(page);

  // Finish a workout, then remove the workout row (sets cascade) to simulate deletion.
  await page.goto("/gym/log");
  const awakening = page.getByRole("dialog", { name: "Hunter System awakening" });
  const awakeningShown = await awakening
    .waitFor({ state: "visible", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (awakeningShown) {
    await awakening.getByRole("button", { name: "Skip intro" }).click();
    await expect(awakening).toBeHidden();
  }
  await page.getByRole("button", { name: "Start Push" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await page.locator("#set-reps").fill("5");
  await page.locator("#set-weight").fill("20");
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(page.getByText("5 × 20 kg").first()).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Session Summary" })).toBeVisible();

  const workoutId = queryOne<{ id: string }>(
    "select id from workouts where duration_min is not null order by created_at desc limit 1",
  )!.id;
  withE2eDb((sqlite) => {
    sqlite.pragma("foreign_keys = ON");
    sqlite.prepare("delete from workouts where id = ?").run(workoutId);
  });
  expect(queryOne("select id from workouts where id = ?", workoutId)).toBeUndefined();
  expect(
    queryAll("select id from workout_sets where workout_id = ?", workoutId),
  ).toHaveLength(0);

  await expectHealthyPage(page, "/gym");
  await expectHealthyPage(page, "/gym/records");
  await expect(page.getByText("Level / Rank", { exact: true })).toBeVisible();
  const levelText = await page.getByText("Level / Rank", { exact: true }).locator("xpath=../span[2]").innerText();
  const levelMatch = /Lv (\d+)/.exec(levelText);
  expect(levelMatch, `records level text: ${levelText}`).not.toBeNull();
  expect(Number(levelMatch![1])).toBeGreaterThanOrEqual(1);
  await expectGymLevelComputes(page);
  await expectHealthyPage(page, "/analytics?range=month&tab=gym");

  await expectAllPagesHealthy(page);
});
