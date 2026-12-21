import { test, expect } from "@playwright/test";
import { createTracker, todayISO, uniqueName } from "./helpers";

// Runs against a production server/Docker stack via E2E_BASE_URL. Unlike the
// other specs, it never touches a local database file: every check goes through
// the UI or HTTP API and creates its own uniquely named data.

test("seeded defaults exist in production", async ({ page }) => {
  await page.goto("/settings/areas");
  await expect(page.getByRole("heading", { name: "Areas", level: 1 })).toBeVisible();
  for (const area of ["Health", "Career", "Finance", "Learning", "Hobbies", "Relationships"]) {
    await expect(page.getByRole("textbox", { name: `${area} name` })).toHaveValue(area);
  }

  await page.goto("/finance/categories");
  await expect(page.getByRole("heading", { name: "Categories", level: 1 })).toBeVisible();
  for (const category of ["Salary", "Food", "Groceries", "Rent"]) {
    await expect(page.getByRole("textbox", { name: `${category} name` })).toHaveValue(category);
  }

  await page.goto("/hobbies");
  for (const tracker of ["Badminton", "Reading", "Meditation"]) {
    await expect(page.getByText(tracker, { exact: true }).first()).toBeVisible();
  }

  await page.goto("/gym/log");
  await expect(page.getByText("Bench Press").first()).toBeVisible();
});

test("creates and persists its own task, tracker and backup", async ({ page }) => {
  const taskTitle = uniqueName("Prod smoke task");
  await page.goto("/tasks?view=backlog");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await page.getByLabel("Quick add task").fill(taskTitle);
  await page.getByLabel("Quick add task").press("Enter");
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();

  const trackerName = uniqueName("Prod tracker");
  await createTracker(page, { name: trackerName, kind: "Count", unit: "reps", period: "Day" });
  const card = page.getByRole("link", { name: trackerName, exact: true });
  await expect(card).toBeVisible();
  await card.click();
  await expect(page.getByRole("heading", { name: trackerName, level: 1 })).toBeVisible();
  const logForm = page.locator("form", { has: page.getByLabel("Value (reps)") });
  await page.getByLabel("Value (reps)").fill("7");
  await logForm.getByRole("button", { name: "Save log" }).click();
  await expect(page.getByText("Log saved.")).toBeVisible();

  // Reload proves the data is committed to the mounted SQLite volume.
  await page.reload();
  const history = page.locator("section", {
    has: page.getByRole("heading", { name: "History", exact: true }),
  });
  await expect(history.getByText("7 reps", { exact: true })).toBeVisible();

  await page.goto("/tasks?view=backlog");
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();

  const backup = await page.request.post("/api/backups");
  expect(backup.status()).toBe(200);
  const body = (await backup.json()) as { ok?: boolean; filename?: string; backups?: unknown[] };
  expect(body.ok).toBe(true);
  expect(body.filename).toBe(`planner-${todayISO()}.db`);
  expect(Array.isArray(body.backups) && body.backups.length > 0).toBe(true);
});
