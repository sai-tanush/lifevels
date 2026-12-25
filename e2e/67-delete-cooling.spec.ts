import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { E2E_PASSWORD, resetAdminState, waitForHydrated } from "./helpers";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const PASSWORD = "correct-horse-battery";
const SCHEDULE_COPY =
  "Your account is deleted 24 hours after you confirm. Sign in before then to cancel.";
const CANCELLED_COPY = "Deletion cancelled. Your account is untouched.";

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
const DEV_MAIL_DIR = process.env.DEV_MAIL_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.DEV_MAIL_DIR.trim())
  : path.resolve(process.cwd(), "data/e2e-dev-mail");

type AccountUser = {
  id: string;
  email: string;
  context: BrowserContext;
  page: Page;
};

type SystemUserRow = {
  id: string;
  status: string;
  role: string;
  session_version: number;
  deletion_scheduled_at: number | null;
};

type DevMail = {
  to: string;
  template: string;
  subject: string;
  variables: Record<string, string | number>;
  html: string;
  text: string;
};

const createdUserIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `taskh-${prefix}-${stamp}@taskh-${stamp}.example.com`;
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

function systemUserRow(userId: string): SystemUserRow | null {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare(
        "select id, status, role, session_version, deletion_scheduled_at from users where id = ?",
      )
      .get(userId) as SystemUserRow | undefined;
    return row ?? null;
  });
}

function setDeletionScheduledAt(userId: string, timestampMs: number | null): void {
  withSystemDb((sqlite) => {
    sqlite
      .prepare("update users set deletion_scheduled_at = ? where id = ?")
      .run(timestampMs, userId);
  });
}

function mailCount(template: string, userId: string): number {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare("select count(*) as count from email_outbox where template = ? and user_id = ?")
      .get(template, userId) as { count: number };
    return Number(row.count);
  });
}

function auditCount(action: string, targetId: string): number {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare("select count(*) as count from admin_audit where action = ? and target_id = ?")
      .get(action, targetId) as { count: number };
    return Number(row.count);
  });
}

function devMail(to: string, template: string): DevMail | null {
  if (!fs.existsSync(DEV_MAIL_DIR)) return null;
  for (const file of fs.readdirSync(DEV_MAIL_DIR)) {
    if (!file.endsWith(`-${template}.json`)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(path.join(DEV_MAIL_DIR, file), "utf8")) as DevMail;
      if (parsed.to === to && parsed.template === template) return parsed;
    } catch {
      // ignore a file mid-write and retry on the next poll
    }
  }
  return null;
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

async function openSecondDevice(
  browser: Browser,
  baseURL: string,
  email: string,
): Promise<BrowserContext> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET },
  });
  expect(response.status(), `second device sign-in for ${email}`).toBe(200);
  return context;
}

async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function scheduleDeletionViaUi(page: Page, email: string, password: string): Promise<void> {
  await page.goto("/settings/account");
  await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
  await expect(page.locator("body")).toContainText(SCHEDULE_COPY);
  await page.getByRole("button", { name: "Delete my account" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Email").fill(email);
  await dialog.getByLabel("Current password").fill(password);
  await dialog.getByRole("button", { name: "Schedule deletion" }).click();
  await expect(page).toHaveURL(/\/login\?deletion=scheduled$/);
  await expect(page.getByTestId("login-deletion-scheduled")).toContainText(
    "Your account is scheduled for deletion in 24 hours. Sign in before then to cancel.",
  );
}

async function runAccountPurge(ownerPage: Page): Promise<void> {
  await ownerPage.context().clearCookies({ name: "lifevels_admin_reauth" });
  await ownerPage.goto("/admin/system");
  await waitForHydrated(ownerPage);
  await ownerPage.getByTestId("system-job-run-account-purge").click();
  const sheet = ownerPage.getByRole("dialog");
  await expect(sheet).toBeVisible();
  await sheet.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
  await sheet.getByRole("button", { name: "Confirm", exact: true }).click();
  await expect(sheet).toBeHidden();
  await ownerPage.getByTestId("system-job-run-account-purge").click();
}

test.beforeEach(() => {
  resetAdminState();
});

test.afterAll(() => {
  if (createdUserIds.size === 0 || !fs.existsSync(SYSTEM_DB_PATH)) return;
  withSystemDb((sqlite) => {
    for (const id of createdUserIds) {
      sqlite.prepare("delete from users where id = ?").run(id);
      sqlite.prepare("delete from user_credentials where user_id = ?").run(id);
      sqlite.prepare("delete from auth_tokens where user_id = ?").run(id);
      sqlite.prepare("delete from api_tokens where user_id = ?").run(id);
    }
  });
  for (const id of createdUserIds) {
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${userDbPath(id)}${suffix}`, { force: true });
    }
  }
});

test("scheduling deletion signs out every device, keeps the account and emails the deletion time", async ({
  browser,
  baseURL,
}) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "schedule",
    name: "Cooling Person",
    password: PASSWORD,
  });
  const secondDevice = await openSecondDevice(browser, baseURL!, user.email);
  try {
    expect((await user.context.request.get("/api/auth/me")).status()).toBe(200);
    expect((await secondDevice.request.get("/api/auth/me")).status()).toBe(200);

    const before = systemUserRow(user.id)!;
    await scheduleDeletionViaUi(user.page, user.email, PASSWORD);

    const after = systemUserRow(user.id)!;
    expect(after.id).toBe(user.id);
    expect(after.status).toBe("active");
    expect(after.session_version).toBe(before.session_version + 1);
    expect(after.deletion_scheduled_at).not.toBeNull();
    const scheduledAt = Number(after.deletion_scheduled_at);
    expect(scheduledAt).toBeGreaterThan(Date.now() + 23 * 60 * 60 * 1000);
    expect(scheduledAt).toBeLessThan(Date.now() + 25 * 60 * 60 * 1000);
    expect(fs.existsSync(userDbPath(user.id))).toBe(true);

    const secondPage = await secondDevice.newPage();
    await secondPage.goto("/dashboard");
    await expect(secondPage).toHaveURL(/\/login\?error=session_expired$/);
    await secondPage.close();
    await user.page.goto("/dashboard");
    await expect(user.page).toHaveURL(/\/login\?next=/);

    await expect.poll(() => devMail(user.email, "account_deletion_scheduled")).not.toBeNull();
    const mail = devMail(user.email, "account_deletion_scheduled")!;
    expect(mail.subject).toBe("Your Lifevels account is scheduled for deletion");
    expect(mail.html).toContain("Sign in before then to cancel");
    expect(mail.html).toContain("/login");
    expect(mail.text).toContain("Sign in before then to cancel");
    expect(mail.text).toContain("/login");
    const expectedTime = new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Asia/Kolkata",
      timeZoneName: "short",
    }).format(new Date(scheduledAt));
    expect(mail.variables.deletionAt).toBe(expectedTime);
    expect(mail.html).toContain(expectedTime);
    expect(mailCount("account_deletion_scheduled", user.id)).toBe(1);
    expect(mailCount("account_deleted", user.id)).toBe(0);
  } finally {
    await secondDevice.close();
    await user.context.close();
  }
});

test("signing in before the deletion time cancels it and shows the notice once", async ({
  browser,
  baseURL,
}) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "cancel",
    name: "Cancel Person",
    password: PASSWORD,
  });
  try {
    await scheduleDeletionViaUi(user.page, user.email, PASSWORD);
    expect(systemUserRow(user.id)?.deletion_scheduled_at).not.toBeNull();

    await submitLogin(user.page, user.email, PASSWORD);
    await expect(user.page.getByTestId("deletion-cancelled-notice")).toContainText(CANCELLED_COPY);
    await expect(user.page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    expect(systemUserRow(user.id)?.deletion_scheduled_at).toBeNull();
    expect(systemUserRow(user.id)?.status).toBe("active");

    await user.page.goto("/dashboard");
    await expect(user.page.getByTestId("deletion-cancelled-notice")).toHaveCount(0);
  } finally {
    await user.context.close();
  }
});

test("admin shows a scheduled deletion and the account-purge job removes the due account", async ({
  browser,
  baseURL,
  page: ownerPage,
}) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "purge",
    name: "Due Person",
    password: PASSWORD,
  });
  try {
    await scheduleDeletionViaUi(user.page, user.email, PASSWORD);

    await ownerPage.goto(`/admin/users?q=${encodeURIComponent(user.email)}`);
    await expect(
      ownerPage.locator('[data-testid="admin-user-row"]').filter({ hasText: "Due Person" }),
    ).toContainText("Deletion scheduled for");
    await ownerPage.goto(`/admin/users/${user.id}`);
    await expect(ownerPage.getByTestId("admin-user-deletion-scheduled")).toContainText(
      "Deletion scheduled for",
    );

    setDeletionScheduledAt(user.id, Date.now() - 60_000);
    await runAccountPurge(ownerPage);
    await expect.poll(() => systemUserRow(user.id)).toBeNull();
    expect(fs.existsSync(userDbPath(user.id))).toBe(false);
    expect(mailCount("account_deleted", user.id)).toBe(1);
    expect(mailCount("account_deletion_scheduled", user.id)).toBe(1);
  } finally {
    await user.context.close();
  }
});

test("the owner can cancel a scheduled deletion from the user detail page with recent auth", async ({
  browser,
  baseURL,
  page: ownerPage,
}) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "admin-cancel",
    name: "Cancel Admin Person",
    password: PASSWORD,
  });
  try {
    await scheduleDeletionViaUi(user.page, user.email, PASSWORD);
    await ownerPage.context().clearCookies({ name: "lifevels_admin_reauth" });
    await ownerPage.goto(`/admin/users/${user.id}`);
    await waitForHydrated(ownerPage);
    await expect(ownerPage.getByTestId("admin-user-deletion-scheduled")).toContainText(
      "Deletion scheduled for",
    );
    await expect(ownerPage.getByTestId("admin-cancel-deletion-reauth")).toBeVisible();
    await ownerPage.getByTestId("admin-cancel-deletion-reauth").click();
    const reauthSheet = ownerPage.getByRole("dialog");
    await expect(reauthSheet).toBeVisible();
    await reauthSheet.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
    await reauthSheet.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(reauthSheet).toBeHidden();

    await expect(ownerPage.getByTestId("admin-cancel-deletion")).toBeVisible({ timeout: 15_000 });
    await ownerPage.getByTestId("admin-cancel-deletion").click();
    const confirmSheet = ownerPage.getByRole("dialog");
    await expect(confirmSheet).toBeVisible();
    await confirmSheet.getByTestId("admin-confirm-action").click();
    await expect.poll(() => systemUserRow(user.id)?.deletion_scheduled_at).toBeNull();
    await expect(ownerPage.getByTestId("admin-user-deletion-scheduled")).toHaveCount(0);
    expect(systemUserRow(user.id)?.status).toBe("active");
    expect(auditCount("user.deletion_cancel", user.id)).toBe(1);
  } finally {
    await user.context.close();
  }
});

test("signing in after the deadline is refused without revealing the due state to a wrong password", async ({
  browser,
  baseURL,
}) => {
  const user = await createUser(browser, baseURL!, {
    prefix: "due-login",
    name: "Due Login Person",
    password: PASSWORD,
  });
  try {
    await scheduleDeletionViaUi(user.page, user.email, PASSWORD);
    setDeletionScheduledAt(user.id, Date.now() - 60_000);

    await submitLogin(user.page, user.email, "wrong-long-password");
    await expect(user.page.locator("#login-error")).toHaveText("Email or password is wrong.");
    expect(systemUserRow(user.id)?.deletion_scheduled_at).not.toBeNull();

    await submitLogin(user.page, user.email, PASSWORD);
    await expect(user.page.locator("#login-error")).toHaveText(
      "This account is scheduled for deletion and can no longer be recovered.",
    );
    expect(systemUserRow(user.id)?.deletion_scheduled_at).not.toBeNull();
    await user.page.goto("/dashboard");
    await expect(user.page).toHaveURL(/\/login\?next=/);
  } finally {
    await user.context.close();
  }
});

test("admin does not show the cancel control on the owner's own scheduled deletion row", async ({
  browser,
  baseURL,
  page: ownerPage,
}) => {
  const owner = withSystemDb((sqlite) => {
    const row = sqlite.prepare("select id from users where role = 'owner' limit 1").get() as
      { id: string } | undefined;
    return row ?? null;
  });
  expect(owner, "owner account exists after auth setup").not.toBeNull();
  if (!owner) return;

  const member = await createUser(browser, baseURL!, {
    prefix: "own-row",
    name: "Other Scheduled Person",
    password: PASSWORD,
  });
  const scheduledAt = Date.now() + 60 * 60 * 1000;
  try {
    await ownerPage.context().clearCookies({ name: "lifevels_admin_reauth" });
    setDeletionScheduledAt(owner.id, scheduledAt);
    setDeletionScheduledAt(member.id, scheduledAt);

    await ownerPage.goto(`/admin/users/${owner.id}`);
    await waitForHydrated(ownerPage);
    await expect(ownerPage.getByTestId("admin-user-deletion-scheduled")).toContainText(
      "Deletion scheduled for",
    );
    await expect(ownerPage.getByTestId("admin-cancel-deletion-reauth")).toHaveCount(0);
    await expect(ownerPage.getByTestId("admin-cancel-deletion")).toHaveCount(0);

    await ownerPage.goto(`/admin/users/${member.id}`);
    await waitForHydrated(ownerPage);
    await expect(ownerPage.getByTestId("admin-cancel-deletion-reauth")).toBeVisible();
  } finally {
    setDeletionScheduledAt(owner.id, null);
    await member.context.close();
  }
});
