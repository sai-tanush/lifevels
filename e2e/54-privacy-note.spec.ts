import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DB_PATH.replace(/\.db$/i, "-users");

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
  return `privacy-note-${stamp}@admin-privacy-${stamp}.example.com`;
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
    data: { email: uniqueEmail(), secret: TEST_LOGIN_SECRET, name: "Privacy Member" },
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  await skipOnboardingFor(context, body.user.id);
  return { context, id: body.user.id };
}

test("settings account explains the metadata the owner sees and what is never visible", async ({
  browser,
  baseURL,
  page,
}) => {
  const member = await createMember(browser, baseURL!);
  try {
    const memberPage = await member.context.newPage();
    await memberPage.goto("/settings/account");
    await expect(memberPage.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    const note = memberPage.getByTestId("account-privacy-note");
    await expect(note).toBeVisible();
    await expect(note).toContainText("that you signed in");
    await expect(note).toContainText("when you were last active");
    await expect(note).toContainText("which area of the app you used and how often");
    await expect(note).toContainText("errors the app reported");
    await expect(note).toContainText("how many assistant runs happened and how they ended");
    await expect(note).toContainText("whether account emails were delivered");
    await expect(note).toContainText(
      "They never see your tasks, goals, notes, journal, money, chat text or API keys.",
    );
    await expect(note).not.toContainText("password");
    await expect(memberPage.locator('a[href="/admin"]')).toHaveCount(0);

    // The owner still keeps the Admin link back from account settings.
    await page.goto("/settings/account");
    await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    await expect(page.getByTestId("account-privacy-note")).toBeVisible();
    const adminLink = page.locator('a[href="/admin"]').first();
    await expect(adminLink).toBeVisible();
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
