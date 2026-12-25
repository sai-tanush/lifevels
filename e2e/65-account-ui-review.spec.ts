import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const PASSWORD = "correct-horse-battery";
const DISABLED_MESSAGE = "This account is disabled. Contact the person who runs this Lifevels.";

const DATABASE_PATH = path.resolve(
  process.cwd(),
  process.env.DATABASE_PATH?.trim() || "data/e2e.db",
);
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DATABASE_PATH.replace(/\.db$/i, ".system.db");
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DATABASE_PATH.replace(/\.db$/i, "-users");

type AccountUser = {
  id: string;
  email: string;
  context: BrowserContext;
  page: Page;
};

const createdUserIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `review-ui-${prefix}-${stamp}@review-${stamp}.example.com`;
}

function userDbPath(userId: string): string {
  return path.join(USERS_DIR, `${userId}.db`);
}

function withSystemDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function setPasswordCredential(userId: string, password: string): void {
  const hash = bcrypt.hashSync(password, 4);
  withSystemDb((sqlite) => {
    sqlite
      .prepare(
        "insert into user_credentials (user_id, password_hash) values (?, ?) on conflict(user_id) do update set password_hash = excluded.password_hash",
      )
      .run(userId, hash);
  });
}

function setUserStatus(userId: string, status: "active" | "disabled"): void {
  withSystemDb((sqlite) => {
    sqlite.prepare("update users set status = ? where id = ?").run(status, userId);
  });
}

function systemUserExists(userId: string): boolean {
  return withSystemDb((sqlite) => {
    const row = sqlite.prepare("select id from users where id = ?").get(userId) as
      { id: string } | undefined;
    return Boolean(row);
  });
}

function accountDeletedMailCount(userId: string): number {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare(
        "select count(*) as count from email_outbox where template = 'account_deleted' and user_id = ?",
      )
      .get(userId) as { count: number };
    return Number(row.count);
  });
}

function scheduledDeletionMailCount(userId: string): number {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare(
        "select count(*) as count from email_outbox where template = 'account_deletion_scheduled' and user_id = ?",
      )
      .get(userId) as { count: number };
    return Number(row.count);
  });
}

function deletionScheduledAt(userId: string): number | null {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare("select deletion_scheduled_at as scheduledAt from users where id = ?")
      .get(userId) as { scheduledAt: number | null } | undefined;
    return row?.scheduledAt ?? null;
  });
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

function loginReasons(email: string): string[] {
  return withSystemDb((sqlite) => {
    const rows = sqlite
      .prepare(
        "select reason from login_events where email_masked = ? and method = 'password' order by rowid desc",
      )
      .all(maskEmail(email)) as Array<{ reason: string }>;
    return rows.map((row) => row.reason);
  });
}

async function createUser(
  browser: Browser,
  baseURL: string,
  options: { prefix: string; name: string; password?: string },
): Promise<AccountUser> {
  const email = uniqueEmail(options.prefix);
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET, name: options.name },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  createdUserIds.add(body.user.id);
  const init = await context.request.get("/api/export/json");
  expect(init.status(), "initialize fresh user database").toBe(200);
  const sqlite = new Database(userDbPath(body.user.id));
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
  if (options.password) setPasswordCredential(body.user.id, options.password);
  const page = await context.newPage();
  return { id: body.user.id, email, context, page };
}

async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

test.afterAll(() => {
  if (createdUserIds.size === 0) return;
  for (const id of createdUserIds) {
    withSystemDb((sqlite) => {
      sqlite.prepare("delete from users where id = ?").run(id);
      sqlite.prepare("delete from user_credentials where user_id = ?").run(id);
      sqlite.prepare("delete from api_tokens where user_id = ?").run(id);
    });
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${userDbPath(id)}${suffix}`, { force: true });
    }
  }
});

test("password accounts schedule deletion after email and current password confirmation", async ({
  browser,
  baseURL,
}) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "password-delete",
    name: "Password Delete",
    password: PASSWORD,
  });
  try {
    await user.page.goto("/settings/account");
    await expect(user.page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    await expect(user.page.locator("body")).toContainText(
      "Your account is deleted 24 hours after you confirm. Sign in before then to cancel.",
    );
    await user.page.getByRole("button", { name: "Delete my account" }).click();
    const dialog = user.page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Current password")).toBeVisible();
    await expect(dialog.getByLabel("Type DELETE")).toHaveCount(0);

    const confirm = dialog.getByRole("button", { name: "Schedule deletion" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Email").fill(user.email);
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Current password").fill("wrong-long-password");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(dialog.getByRole("alert")).toContainText("Current password is wrong.");
    expect(systemUserExists(user.id)).toBe(true);

    await dialog.getByLabel("Current password").fill(PASSWORD);
    await confirm.click();
    await expect(user.page).toHaveURL(/\/login\?deletion=scheduled$/);
    await expect(user.page.getByTestId("login-deletion-scheduled")).toContainText(
      "Your account is scheduled for deletion in 24 hours. Sign in before then to cancel.",
    );
    expect(systemUserExists(user.id)).toBe(true);
    expect(deletionScheduledAt(user.id)).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    expect(accountDeletedMailCount(user.id)).toBe(0);
    expect(scheduledDeletionMailCount(user.id)).toBe(1);
  } finally {
    await user.context.close();
  }
});

test("Google-only accounts must type DELETE as well as the email to schedule deletion", async ({ browser, baseURL }) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "google-delete",
    name: "Google Delete",
  });
  try {
    await user.page.goto("/settings/account");
    await expect(user.page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    await user.page.getByRole("button", { name: "Delete my account" }).click();
    const dialog = user.page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByLabel("Current password")).toHaveCount(0);
    await expect(dialog.getByLabel("Type DELETE")).toBeVisible();

    const confirm = dialog.getByRole("button", { name: "Schedule deletion" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Email").fill(user.email);
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Type DELETE").fill("NOPE");
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Type DELETE").fill("delete");
    await expect(confirm).toBeEnabled();
    await confirm.click();
    await expect(user.page).toHaveURL(/\/login\?deletion=scheduled$/);
    await expect(user.page.getByTestId("login-deletion-scheduled")).toContainText(
      "Your account is scheduled for deletion in 24 hours. Sign in before then to cancel.",
    );
    expect(systemUserExists(user.id)).toBe(true);
    expect(deletionScheduledAt(user.id)).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    expect(accountDeletedMailCount(user.id)).toBe(0);
    expect(scheduledDeletionMailCount(user.id)).toBe(1);
  } finally {
    await user.context.close();
  }
});

test("disabled accounts show the disabled message only after the right password", async ({
  browser,
  baseURL,
}) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "disabled-login",
    name: "Disabled Login",
    password: PASSWORD,
  });
  setUserStatus(user.id, "disabled");
  const loginContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  try {
    const loginPage = await loginContext.newPage();
    await loginPage.goto("/login");
    await submitLogin(loginPage, user.email, "wrong-long-password");
    await expect(
      loginPage.getByRole("alert").filter({ hasText: "Email or password is wrong." }),
    ).toBeVisible();
    await expect(loginPage).toHaveURL(/\/login/);

    await submitLogin(loginPage, user.email, PASSWORD);
    await expect(loginPage.getByRole("alert").filter({ hasText: DISABLED_MESSAGE })).toBeVisible();
    await expect(loginPage).toHaveURL(/\/login/);
    expect(loginReasons(user.email).slice(0, 2)).toEqual(["disabled", "disabled"]);
  } finally {
    await loginContext.close();
    await user.context.close();
  }
});
