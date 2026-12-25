import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { E2E_PASSWORD, signInWithOwnerPassword, waitForHydrated } from "./helpers";
import { waitForMail } from "./mail";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");
const USERS_DIR = process.env.USERS_DIR?.trim()
  ? path.resolve(process.cwd(), process.env.USERS_DIR.trim())
  : DB_PATH.replace(/\.db$/i, "-users");
const trackedUsers: Array<{ id: string; email: string }> = [];
const trackedOutboxIds: string[] = [];
const trackedOutboxEmails: string[] = [];

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `system51-${prefix}-${stamp}@example.com`;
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

function resetSystemState(): void {
  if (!fs.existsSync(SYSTEM_DB_PATH)) return;
  withSystemDb((sqlite) => {
    sqlite
      .prepare(
        "delete from system_settings where key in ('maintenance_banner', 'admin.signup_policy')",
      )
      .run();
  });
}

function userDbPath(userId: string): string {
  return path.join(USERS_DIR, `${userId}.db`);
}

async function skipOnboardingFor(context: BrowserContext, userId: string): Promise<void> {
  const init = await context.request.get("/api/export/json");
  expect(init.status(), "initialize fresh user database").toBe(200);
  const sqlite = new Database(userDbPath(userId));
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
  email: string,
): Promise<{ context: BrowserContext; page: Page; userId: string }> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 390, height: 844 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET, name: "System Member" },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string; email: string } };
  trackedUsers.push({ id: body.user.id, email: body.user.email });
  await skipOnboardingFor(context, body.user.id);
  const page = await context.newPage();
  return { context, page, userId: body.user.id };
}

async function freshOwnerLogin(page: Page): Promise<void> {
  await page.context().clearCookies();
  await signInWithOwnerPassword(page, E2E_PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/);
}

function cleanupTracked(): void {
  if (trackedUsers.length > 0 && fs.existsSync(SYSTEM_DB_PATH)) {
    withSystemDb((sqlite) => {
      for (const user of trackedUsers) {
        sqlite.prepare("delete from users where id = ?").run(user.id);
        sqlite.prepare("delete from user_credentials where user_id = ?").run(user.id);
        sqlite.prepare("delete from auth_tokens where user_id = ?").run(user.id);
        sqlite.prepare("delete from api_tokens where user_id = ?").run(user.id);
        sqlite.prepare("delete from email_outbox where to_email = ?").run(user.email);
      }
    });
    for (const user of trackedUsers) {
      for (const suffix of ["", "-wal", "-shm"]) {
        fs.rmSync(`${userDbPath(user.id)}${suffix}`, { force: true });
      }
    }
    trackedUsers.length = 0;
  }
  if (
    fs.existsSync(SYSTEM_DB_PATH) &&
    (trackedOutboxIds.length > 0 || trackedOutboxEmails.length > 0)
  ) {
    withSystemDb((sqlite) => {
      const byId = sqlite.prepare("delete from email_outbox where id = ?");
      for (const id of trackedOutboxIds) byId.run(id);
      const byEmail = sqlite.prepare("delete from email_outbox where to_email = ?");
      for (const email of trackedOutboxEmails) byEmail.run(email);
    });
    trackedOutboxIds.length = 0;
    trackedOutboxEmails.length = 0;
  }
  resetSystemState();
}

test.beforeEach(() => {
  resetSystemState();
});

test.afterEach(() => {
  cleanupTracked();
});

test("owner system page lists every section; banner sanitizes and shows for a member", async ({
  browser,
  baseURL,
  page,
}) => {
  await freshOwnerLogin(page);
  await page.goto("/admin/system");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "System", level: 1 })).toBeVisible();
  for (const heading of [
    "Jobs",
    "Backups",
    "Storage",
    "Email outbox",
    "Security",
    "Runtime",
    "Maintenance banner",
    "Rate limits",
    "Sign-up & allowlist",
  ]) {
    await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  }
  await expect(page.getByTestId("system-runtime")).toBeVisible();
  await expect(page.getByTestId("system-backups")).toBeVisible();

  const bannerInput = page.locator("#system-banner-input");
  await bannerInput.fill("<b>Maintenance</b> tonight 22:00 <script>alert(1)</script>");
  await page.getByTestId("system-banner-save").click();
  await expect(bannerInput).toHaveValue("Maintenance tonight 22:00");
  expect(
    withSystemDb(
      (sqlite) =>
        (
          sqlite
            .prepare("select value from system_settings where key = 'maintenance_banner'")
            .get() as { value?: string } | undefined
        )?.value,
    ),
  ).toBe("Maintenance tonight 22:00");

  const email = uniqueEmail("banner");
  const member = await createMember(browser, baseURL!, email);
  try {
    await member.page.goto("/dashboard");
    const banner = member.page.getByTestId("maintenance-banner");
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("Maintenance tonight 22:00");
    await expect(banner).not.toContainText("<b>");
    const denied = await member.page.goto("/admin/system");
    expect(denied?.status()).toBe(404);
  } finally {
    await member.context.close();
  }

  await bannerInput.fill("");
  await page.getByTestId("system-banner-save").click();
  await expect
    .poll(() =>
      withSystemDb((sqlite) =>
        sqlite.prepare("select value from system_settings where key = 'maintenance_banner'").get(),
      ),
    )
    .toBeUndefined();
});

test("retries a dead email without showing its variables", async ({ baseURL, page }) => {
  await freshOwnerLogin(page);
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const email = `system51-retry-${stamp}@example.com`;
  const masked = "s***@example.com";
  const id = `system51-retry-${stamp}`;
  const variableMarker = "variable-private-marker-xyz";
  const now = Date.now();
  trackedOutboxIds.push(id);
  trackedOutboxEmails.push(email);
  withSystemDb((sqlite) => {
    sqlite
      .prepare(
        `insert into email_outbox
          (id, to_email, template, variables_json, status, attempts, next_attempt_at, last_error, created_at)
         values (?, ?, 'welcome', ?, 'dead', 5, ?, ?, ?)`,
      )
      .run(
        id,
        email,
        JSON.stringify({
          name: "Retry Test",
          appUrl: baseURL ?? "http://localhost:4815",
          private: variableMarker,
        }),
        now,
        "Simulated dead row: provider rejected the recipient.",
        now,
      );
  });

  await page.goto("/admin/system");
  await waitForHydrated(page);
  const row = page.getByTestId("system-email-failure").filter({ hasText: masked });
  await expect(row).toBeVisible();
  await expect(row).toContainText("welcome");
  const bodyText = await page.locator("body").innerText();
  expect(bodyText).not.toContain(email);
  expect(bodyText).not.toContain(variableMarker);

  await row.getByRole("button", { name: /Retry email/ }).click();
  await expect
    .poll(
      () =>
        withSystemDb(
          (sqlite) =>
            (
              sqlite.prepare("select status from email_outbox where id = ?").get(id) as
                { status?: string } | undefined
            )?.status,
        ),
      { timeout: 20_000 },
    )
    .toBe("sent");
  await expect(row).toHaveCount(0);
  const auditCount = withSystemDb(
    (sqlite) =>
      (
        sqlite
          .prepare(
            "select count(*) as c from admin_audit where action = 'system.email.retry' and target_id = ?",
          )
          .get(id) as { c: number }
      ).c,
  );
  expect(auditCount).toBe(1);
});

test("invite adds an email to the allowlist and lets it sign up", async ({
  baseURL,
  browser,
  page,
}) => {
  await freshOwnerLogin(page);
  await page.goto("/admin/system");
  await waitForHydrated(page);

  await page.getByLabel("Sign-up mode").selectOption("allowlist");
  await page.getByTestId("system-signup-save").click();
  await expect
    .poll(() =>
      withSystemDb(
        (sqlite) =>
          (
            sqlite
              .prepare("select value from system_settings where key = 'admin.signup_policy'")
              .get() as { value?: string } | undefined
          )?.value ?? "",
      ),
    )
    .toContain('"mode":"allowlist"');

  const email = uniqueEmail("invite");
  await page.getByLabel("Invite email").fill(email);
  await page.getByTestId("system-invite-submit").click();
  await expect(page.getByTestId("system-allowlist")).toContainText(email);

  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  try {
    const signupPage = await context.newPage();
    await signupPage.goto("/signup");
    await signupPage.getByLabel("Name").fill("Invited Person");
    await signupPage.getByLabel("Email").fill(email);
    await signupPage.getByLabel("Password", { exact: true }).fill("correct-horse-battery");
    await signupPage.getByRole("button", { name: "Create account" }).click();
    await expect(signupPage.getByRole("heading", { name: "Check your email" })).toBeVisible();
    await waitForMail({ to: email, template: "verify_email" });
    const user = withSystemDb(
      (sqlite) =>
        sqlite.prepare("select id, email from users where email = ?").get(email) as
          { id: string; email: string } | undefined,
    );
    expect(user?.email).toBe(email);
    if (user) trackedUsers.push({ id: user.id, email: user.email });
  } finally {
    await context.close();
  }
});
