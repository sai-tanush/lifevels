import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { test, expect } from "@playwright/test";
import { isMobilePage, uniqueName } from "./helpers";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}-${stamp}@example.com`;
}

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
  await dialog
    .getByRole("option", { name: /New task/ })
    .first()
    .click();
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
  expect(download.suggestedFilename()).toMatch(/lifevels-export-.*\.json$/);

  const response = await page.request.get("/api/export/json");
  expect(response.status()).toBe(200);
  const json = (await response.json()) as {
    app?: string;
    tables?: Record<string, unknown[]>;
  };
  expect(json.app).toBe("Lifevels");
  expect(json.tables).toBeTruthy();
  expect(Object.keys(json.tables ?? {}).length).toBeGreaterThan(0);
});

test("members see Data instead of Data & backups in settings and the command palette", async ({
  browser,
  baseURL,
}) => {
  const email = uniqueEmail("data-role");
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1600, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  let userId: string | null = null;
  let userDbPath: string | null = null;
  try {
    const login = await context.request.post("/api/auth/test-login", {
      data: { email, secret: TEST_LOGIN_SECRET, name: "Data Member" },
    });
    expect(login.status()).toBe(200);
    const body = (await login.json()) as { user: { id: string } };
    userId = body.user.id;
    const init = await context.request.get("/api/export/json");
    expect(init.status()).toBe(200);

    const dbPath = process.env.DATABASE_PATH?.trim() || "./data/e2e.db";
    const resolvedDb = path.resolve(process.cwd(), dbPath);
    const systemPath = process.env.SYSTEM_DATABASE_PATH?.trim()
      ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
      : resolvedDb.replace(/\.db$/i, ".system.db");
    const usersDir = process.env.USERS_DIR?.trim()
      ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
      : resolvedDb.replace(/\.db$/i, "-users");
    userDbPath = path.join(usersDir, `${body.user.id}.db`);
    const sqlite = new Database(userDbPath);
    try {
      sqlite.pragma("busy_timeout = 5000");
      sqlite
        .prepare(
          "insert into settings (key, value, updated_at) values ('onboarding.status', 'skipped', ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
        )
        .run(Date.now());
    } finally {
      sqlite.close();
    }

    const memberPage = await context.newPage();
    await memberPage.goto("/settings/data");
    await expect(memberPage).toHaveTitle(/^Data · Lifevels$/);
    await expect(memberPage.getByRole("heading", { name: "Data", level: 1 })).toBeVisible();
    await expect(memberPage.getByText("Export your data.", { exact: true })).toBeVisible();
    await expect(
      memberPage.getByRole("navigation", { name: "Settings sections" }).getByRole("link", {
        name: "Data",
        exact: true,
      }),
    ).toBeVisible();
    await expect(memberPage.getByRole("link", { name: "Data & backups", exact: true })).toHaveCount(
      0,
    );

    await memberPage.keyboard.press("Control+k");
    const palette = memberPage.getByRole("dialog", { name: "Command menu" });
    await expect(palette).toBeVisible();
    await palette.getByPlaceholder("Search pages or run a command…").fill("Data");
    await expect(palette.getByRole("option", { name: /^Data\b(?! & backups)/ })).toBeVisible();
    await expect(palette.getByRole("option", { name: /Data & backups/ })).toHaveCount(0);

    if (userId) {
      const system = new Database(systemPath);
      try {
        system.pragma("busy_timeout = 5000");
        system.prepare("delete from users where id = ?").run(userId);
      } finally {
        system.close();
      }
    }
    for (const suffix of ["", "-wal", "-shm"]) {
      if (userDbPath) fs.rmSync(`${userDbPath}${suffix}`, { force: true });
    }
  } finally {
    await context.close();
  }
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
  expect(manifest.name).toBe("Lifevels");
  expect(manifest.display).toBe("standalone");
  expect(manifest.start_url).toBe("/dashboard");
  expect(Array.isArray(manifest.icons) && manifest.icons.length > 0).toBe(true);

  const swResponse = await page.request.get("/sw.js");
  expect(swResponse.status()).toBe(200);
  const swText = await swResponse.text();
  expect(swText.length).toBeGreaterThan(100);
  expect(swText).toContain("addEventListener");
});
