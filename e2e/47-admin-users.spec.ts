import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import { expect, test, type Browser, type BrowserContext } from "@playwright/test";
import { E2E_PASSWORD, resetAdminState, waitForHydrated } from "./helpers";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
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
const MEMBER_PASSWORD = "member-long-password-123";

const createdUserIds: string[] = [];

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  // Unique domain too, so the masked address (first letter + domain) cannot
  // collide with login events left by other specs.
  return `admin-users-${prefix}-${stamp}@users-${stamp}.example.com`;
}

function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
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

function ensureOwnerPasswordCredential(password: string): void {
  const owner = withSystemDb((sqlite) => {
    const row = sqlite.prepare("select id from users where role = 'owner' limit 1").get() as
      { id: string } | undefined;
    return row ?? null;
  });
  expect(owner, "owner account exists after auth setup").not.toBeNull();
  if (owner) setPasswordCredential(owner.id, password);
}

async function createMember(
  browser: Browser,
  baseURL: string,
  options: { prefix: string; name: string; password?: string },
): Promise<{ id: string; email: string; context: BrowserContext }> {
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
  createdUserIds.push(body.user.id);
  if (options.password) setPasswordCredential(body.user.id, options.password);
  return { id: body.user.id, email, context };
}

test.afterAll(() => {
  if (createdUserIds.length === 0 || !fs.existsSync(SYSTEM_DB_PATH)) return;
  withSystemDb((sqlite) => {
    const removeUser = sqlite.prepare("delete from users where id = ?");
    const removeCredentials = sqlite.prepare("delete from user_credentials where user_id = ?");
    const removeTokens = sqlite.prepare("delete from api_tokens where user_id = ?");
    for (const id of createdUserIds) {
      removeUser.run(id);
      removeCredentials.run(id);
      removeTokens.run(id);
    }
  });
  for (const id of createdUserIds) {
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(path.join(USERS_DIR, `${id}${suffix}`), { force: true });
    }
  }
});

test.describe("admin users", () => {
  test.beforeEach(() => {
    resetAdminState();
  });

  test("list filters find a member and detail shows metadata without opening their database", async ({
    page,
    browser,
    baseURL,
  }) => {
    const name = `Filter Person ${Date.now().toString(36)}`;
    const member = await createMember(browser, baseURL!, { prefix: "filter", name });
    try {
      await page.goto("/admin/users");
      await waitForHydrated(page);
      await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();

      await page.getByLabel("Search name or email").fill(member.email);
      await page.getByLabel("Status").selectOption("active");
      await page.getByLabel("Sign-in method").selectOption("google");
      await page.getByLabel("Email verified").selectOption("yes");
      await page.getByLabel("Last seen").selectOption("24h");
      await page.getByRole("button", { name: "Apply" }).click();
      await expect(page).toHaveURL(/\/admin\/users\?/);

      const row = page.locator('[data-testid="admin-user-row"]').filter({ hasText: name });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(maskEmail(member.email));
      await expect(row).not.toContainText(member.email);
      await expect(row).toContainText("Active");
      await expect(row).toContainText("Yes");
      await expect(row).toContainText("Google");
      await expect(row).toContainText("Not created yet");

      // A contradictory filter shows the empty state.
      await page.getByLabel("Status").selectOption("disabled");
      await page.getByRole("button", { name: "Apply" }).click();
      await expect(page.getByText("No users match these filters.")).toBeVisible();

      // Detail page: full email only here, exact link by id.
      await page.goto(`/admin/users/${member.id}`);
      await expect(page.getByTestId("admin-user-email")).toHaveText(member.email);
      await expect(page.getByTestId("admin-user-status")).toHaveText("Active");
      await expect(page.getByTestId("admin-user-methods")).toHaveText("Google");
      await expect(page.getByTestId("admin-user-session-version")).toHaveText("0");
      await expect(page.getByTestId("admin-user-db-size")).toHaveText("Not created yet");
      await expect(page.getByText("No sign-in attempts recorded yet.")).toBeVisible();
      await expect(page.getByText("No emails have been queued for this user.")).toBeVisible();
      await expect(page.getByText("No admin actions recorded for this user yet.")).toBeVisible();
      await expect(page.getByText("No agent runs recorded yet.")).toBeVisible();
      await expect(page.getByRole("heading", { name: "API tokens", exact: true })).toBeVisible();
      expect(fs.existsSync(path.join(USERS_DIR, `${member.id}.db`))).toBe(false);
    } finally {
      await member.context.close();
    }
  });

  test("sign out everywhere ends a session and disabling the account refuses sign-in", async ({
    page,
    browser,
    baseURL,
  }) => {
    const name = `Session Person ${Date.now().toString(36)}`;
    const member = await createMember(browser, baseURL!, {
      prefix: "session",
      name,
      password: MEMBER_PASSWORD,
    });
    try {
      const meBefore = await member.context.request.get("/api/auth/me");
      expect(meBefore.status()).toBe(200);

      await page.goto(`/admin/users/${member.id}`);
      await waitForHydrated(page);
      await expect(page.getByTestId("admin-user-email")).toHaveText(member.email);

      // Sign out everywhere: existing session dies.
      await page.getByTestId("admin-sign-out-everywhere").click();
      const sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      await expect(sheet).toContainText("All existing sessions");
      await sheet.getByTestId("admin-confirm-action").click();
      await expect(
        page.getByRole("status").filter({ hasText: "Signed out on all devices." }),
      ).toBeVisible();
      await expect
        .poll(async () => (await member.context.request.get("/api/auth/me")).status())
        .toBe(401);
      const memberPage = await member.context.newPage();
      await memberPage.goto("/dashboard");
      await expect(memberPage).toHaveURL(/\/login\?error=session_expired$/);
      await memberPage.close();

      // Disable account.
      await page.getByTestId("admin-disable-user").click();
      const disableSheet = page.getByRole("dialog");
      await expect(disableSheet).toBeVisible();
      await expect(disableSheet).toContainText("won't be able to sign in");
      await disableSheet.getByTestId("admin-confirm-action").click();
      await expect(page.getByTestId("admin-user-status")).toHaveText("Disabled");

      // Disabled user cannot sign in through the login form...
      const loginContext = await browser.newContext({
        baseURL: baseURL!,
        viewport: { width: 390, height: 844 },
        storageState: { cookies: [], origins: [] },
      });
      try {
        const loginPage = await loginContext.newPage();
        await loginPage.goto("/login");
        await loginPage.getByLabel("Email", { exact: true }).fill(member.email);
        await loginPage.getByLabel("Password", { exact: true }).fill("wrong-member-password");
        await loginPage.getByRole("button", { name: "Sign in", exact: true }).click();
        await expect(
          loginPage.getByRole("alert").filter({ hasText: "Email or password is wrong." }),
        ).toBeVisible();
        await expect(loginPage).toHaveURL(/\/login/);

        // The right password reveals the disabled state without enumerating accounts.
        await loginPage.getByLabel("Password", { exact: true }).fill(MEMBER_PASSWORD);
        await loginPage.getByRole("button", { name: "Sign in", exact: true }).click();
        await expect(
          loginPage.getByRole("alert").filter({
            hasText: "This account is disabled. Contact the person who runs this Lifevels.",
          }),
        ).toBeVisible();
        await expect(loginPage).toHaveURL(/\/login/);

        // ...and the test sign-in endpoint refuses too.
        const testLogin = await loginContext.request.post("/api/auth/test-login", {
          data: { email: member.email, secret: TEST_LOGIN_SECRET },
        });
        expect(testLogin.status()).toBe(403);
        expect((await testLogin.json()) as { error: string }).toMatchObject({ error: "disabled" });
      } finally {
        await loginContext.close();
      }

      // The disabled filter finds the account.
      await page.goto(`/admin/users?q=${encodeURIComponent(member.email)}&status=disabled`);
      await expect(
        page.locator('[data-testid="admin-user-row"]').filter({ hasText: name }),
      ).toContainText("Disabled");
    } finally {
      await member.context.close();
    }
  });

  test("delete requires fresh re-auth and typed email, then removes the account", async ({
    page,
    browser,
    baseURL,
  }) => {
    const name = `Delete Person ${Date.now().toString(36)}`;
    const member = await createMember(browser, baseURL!, { prefix: "delete", name });
    try {
      ensureOwnerPasswordCredential(E2E_PASSWORD);
      await page.context().clearCookies({ name: "lifevels_admin_reauth" });
      await page.goto(`/admin/users/${member.id}`);
      await waitForHydrated(page);
      await expect(page.getByTestId("admin-user-email")).toHaveText(member.email);

      // Without recent auth the delete trigger is gated behind "Confirm it's you".
      await expect(page.getByTestId("admin-delete-reauth")).toBeVisible();
      await expect(page.getByTestId("admin-delete-open")).toHaveCount(0);

      await page.getByTestId("admin-delete-reauth").click();
      let sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      await sheet.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
      await sheet.getByRole("button", { name: "Confirm", exact: true }).click();
      await expect(sheet).toBeHidden();

      // After re-auth the delete control appears.
      await expect(page.getByTestId("admin-delete-open")).toBeVisible({ timeout: 15_000 });
      await page.getByTestId("admin-delete-open").click();
      sheet = page.getByRole("dialog");
      await expect(sheet).toBeVisible();
      await expect(sheet).toContainText("Offer the existing export first");
      await expect(sheet).toContainText("Settings → Account");

      const confirmInput = sheet.getByLabel(`Type ${member.email} to confirm`);
      const confirmButton = sheet.getByTestId("admin-delete-confirm");
      await expect(confirmButton).toBeDisabled();
      await confirmInput.fill("wrong@example.com");
      await expect(confirmButton).toBeDisabled();
      await confirmInput.fill(member.email);
      await expect(confirmButton).toBeEnabled();
      await confirmButton.click();

      await expect(page).toHaveURL(/\/admin\/users\?deleted=1$/);
      await expect(page.getByTestId("admin-user-deleted")).toContainText("User deleted.");
      createdUserIds.splice(createdUserIds.indexOf(member.id), 1);

      await page.goto(`/admin/users?q=${encodeURIComponent(member.email)}`);
      await expect(page.getByText("No users match these filters.")).toBeVisible();

      const systemState = withSystemDb((sqlite) => ({
        user: sqlite.prepare("select id from users where id = ?").get(member.id) ?? null,
        audit: sqlite
          .prepare(
            "select count(*) as count from admin_audit where action = 'user.delete' and target_id = ?",
          )
          .get(member.id) as { count: number },
        mail: sqlite
          .prepare(
            "select count(*) as count from email_outbox where template = 'account_deleted' and user_id = ?",
          )
          .get(member.id) as { count: number },
      }));
      expect(systemState.user).toBeNull();
      expect(systemState.audit.count).toBe(1);
      expect(systemState.mail.count).toBe(1);
      expect(fs.existsSync(path.join(USERS_DIR, `${member.id}.db`))).toBe(false);
    } finally {
      await member.context.close();
    }
  });
});
