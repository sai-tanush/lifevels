import { test, expect } from "@playwright/test";
import { isMobilePage, uniqueName } from "./helpers";

test("command palette navigates and creates a task", async ({ page }) => {
  const title = uniqueName("Palette task");
  await page.goto("/dashboard");
  await page.waitForLoadState("networkidle");
  await page.keyboard.press("Control+k");
  let dialog = page.getByRole("dialog", { name: "Command menu" });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder("Search pages or run a command…").fill("Tasks");
  await dialog.getByRole("option", { name: /Tasks/ }).first().click();
  await expect(page).toHaveURL(/\/tasks(?:\?|$)/);

  await page.keyboard.press("Control+k");
  dialog = page.getByRole("dialog", { name: "Command menu" });
  await expect(dialog).toBeVisible();
  await dialog.getByPlaceholder("Search pages or run a command…").fill("Create task");
  await dialog.getByRole("option", { name: /New task/ }).first().click();
  await expect(dialog.getByLabel("Task")).toBeVisible();
  await dialog.getByLabel("Task").fill(title);
  await dialog.getByRole("button", { name: "Add task" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByText(title, { exact: true })).toBeVisible();
});

test("keyboard shortcuts navigate and open help", async ({ page }) => {
  test.skip(isMobilePage(page), "Desktop-only: physical keyboard shortcuts");
  await page.goto("/tasks");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await page.keyboard.press("g");
  await page.keyboard.press("d");
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.keyboard.press("g");
  await page.keyboard.press("f");
  await expect(page).toHaveURL(/\/finance$/);

  await page.keyboard.press("?");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Keyboard shortcuts" })).toBeVisible();
  await expect(dialog.getByText("Finance", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

test("settings pages render and data export JSON downloads", async ({ page }) => {
  const pages: Array<[string, string]> = [
    ["/settings", "Settings"],
    ["/settings/preferences", "Preferences"],
    ["/settings/areas", "Areas"],
    ["/settings/integrations", "Integrations"],
    ["/settings/notifications", "Notifications"],
    ["/settings/data", "Data & backups"],
    ["/settings/account", "Account"],
  ];
  for (const [path, heading] of pages) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(200);
    await expect(page.getByRole("heading", { name: heading, level: 1 }).first()).toBeVisible();
  }

  await page.goto("/settings/data");
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("link", { name: "Download JSON" }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/year-planner-export-.*\.json$/);

  const response = await page.request.get("/api/export/json");
  expect(response.status()).toBe(200);
  const json = (await response.json()) as {
    app?: string;
    tables?: Record<string, unknown[]>;
  };
  expect(json.app).toBe("Year Planner");
  expect(json.tables).toBeTruthy();
  expect(Object.keys(json.tables ?? {}).length).toBeGreaterThan(0);
});

test("PWA manifest and service worker are served", async ({ page }) => {
  const manifestResponse = await page.request.get("/manifest.webmanifest");
  expect(manifestResponse.status()).toBe(200);
  const manifest = (await manifestResponse.json()) as {
    name?: string;
    display?: string;
    icons?: unknown[];
    start_url?: string;
  };
  expect(manifest.name).toBe("Planvel");
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/dashboard");
  expect(Array.isArray(manifest.icons) && manifest.icons.length > 0).toBe(true);

  const swResponse = await page.request.get("/sw.js");
  expect(swResponse.status()).toBe(200);
  const swText = await swResponse.text();
  expect(swText.length).toBeGreaterThan(100);
  expect(swText).toContain("addEventListener");
});
