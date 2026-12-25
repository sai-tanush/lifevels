import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { clearBackupThrottle } from "./helpers";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DB_PATH.replace(/\.db$/i, "-users");
const E2E_BACKUP_DIR = path.resolve(
  process.cwd(),
  process.env.BACKUP_DIR?.trim() || "./data/e2e-backups",
);

function withSystemDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function uniqueEmail(): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `security-review-${stamp}@security-review-${stamp}.example.com`;
}

async function skipOnboardingFor(context: BrowserContext, userId: string): Promise<void> {
  const init = await context.request.get("/api/export/json");
  expect(init.status(), "initialize fresh member database").toBe(200);
  const sqlite = new Database(path.join(USERS_DIR, `${userId}.db`));
  try {
    sqlite.pragma("busy_timeout = 5000");
    sqlite
      .prepare(
        "insert into settings (key, value, updated_at) values ('onboarding.status', 'skipped', unixepoch() * 1000) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
      )
      .run();
  } finally {
    sqlite.close();
  }
}

async function createMember(
  browser: Browser,
  baseURL: string,
): Promise<{ context: BrowserContext; id: string }> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email: uniqueEmail(), secret: TEST_LOGIN_SECRET, name: "Security Member" },
  });
  expect(response.status(), "test-login for member").toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  await skipOnboardingFor(context, body.user.id);
  return { context, id: body.user.id };
}

test("members are blocked from backups and only the owner sees backup and job sections", async ({
  browser,
  baseURL,
  page,
}) => {
  const member = await createMember(browser, baseURL!);
  try {
    const memberGet = await member.context.request.get("/api/backups", { maxRedirects: 0 });
    expect(memberGet.status()).toBe(404);
    expect(await memberGet.text()).toBe("Not found.");

    const memberPost = await member.context.request.post("/api/backups", { maxRedirects: 0 });
    expect(memberPost.status()).toBe(404);
    expect(await memberPost.text()).toBe("Not found.");

    const memberPage = await member.context.newPage();
    await memberPage.setViewportSize({ width: 1600, height: 900 });
    const response = await memberPage.goto("/settings/data");
    expect(response?.status()).toBe(200);
    await expect(memberPage).toHaveTitle(/^Data · Lifevels$/);
    await expect(memberPage.getByRole("heading", { name: "Data", level: 1 })).toBeVisible();
    await expect(memberPage.getByText("Export your data.", { exact: true })).toBeVisible();
    const memberSettingsNav = memberPage.getByRole("navigation", { name: "Settings sections" });
    await expect(memberSettingsNav.getByRole("link", { name: "Data", exact: true })).toBeVisible();
    await expect(
      memberSettingsNav.getByRole("link", { name: "Data & backups", exact: true }),
    ).toHaveCount(0);
    await expect(memberPage.getByRole("heading", { name: "Data & backups", level: 1 })).toHaveCount(
      0,
    );
    await expect(memberPage.getByRole("link", { name: "Download JSON" })).toBeVisible();
    await expect(memberPage.getByRole("link", { name: "Download CSV (zip)" })).toBeVisible();
    await expect(memberPage.getByRole("heading", { name: "Database backups" })).toHaveCount(0);
    await expect(memberPage.getByRole("heading", { name: "Scheduled jobs" })).toHaveCount(0);
    const memberText = await memberPage.locator("main").innerText();
    expect(memberText).not.toMatch(/Database backups|Scheduled jobs|Nightly at 02:30/i);
    expect(memberText).not.toMatch(/every user's database|user db|system \d/i);

    // The owner keeps both sections and can still list and run backups.
    clearBackupThrottle();
    try {
      await page.setViewportSize({ width: 1600, height: 900 });
      await page.goto("/settings/data");
      await expect(page).toHaveTitle(/^Data & backups · Lifevels$/);
      await expect(page.getByRole("heading", { name: "Data & backups", level: 1 })).toBeVisible();
      await expect(
        page
          .getByRole("navigation", { name: "Settings sections" })
          .getByRole("link", { name: "Data & backups", exact: true }),
      ).toBeVisible();
      await expect(page.getByRole("heading", { name: "Database backups" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Scheduled jobs" })).toBeVisible();
      const ownerList = await page.request.get("/api/backups");
      expect(ownerList.status()).toBe(200);
      expect(await ownerList.json()).toHaveProperty("backups");

      const ownerRun = await page.request.post("/api/backups");
      expect(ownerRun.status()).toBe(200);
      const ownerRunBody = (await ownerRun.json()) as { ok: boolean; filename: string };
      expect(ownerRunBody).toMatchObject({ ok: true });
      expect(fs.existsSync(E2E_BACKUP_DIR)).toBe(true);

      const memberDownload = await member.context.request.get(
        `/api/backups/${encodeURIComponent(ownerRunBody.filename)}`,
        { maxRedirects: 0 },
      );
      expect(memberDownload.status()).toBe(404);
      expect(await memberDownload.text()).not.toContain("SQLite format 3");

      const ownerRepeat = await page.request.post("/api/backups");
      expect(ownerRepeat.status()).toBe(429);
      expect(await ownerRepeat.json()).toMatchObject({
        ok: false,
        error: expect.stringContaining("60 seconds"),
      });
    } finally {
      clearBackupThrottle();
    }
  } finally {
    await member.context.close();
    if (fs.existsSync(SYSTEM_DB_PATH)) {
      withSystemDb((sqlite) => {
        sqlite.prepare("delete from users where id = ?").run(member.id);
      });
      for (const suffix of ["", "-wal", "-shm"]) {
        fs.rmSync(path.join(USERS_DIR, `${member.id}.db${suffix}`), { force: true });
      }
    }
  }
});
