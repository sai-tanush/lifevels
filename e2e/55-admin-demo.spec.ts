import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { collectAxeFindings, injectAxe, waitForRouteReady } from "../scripts/ui-audit/checks";
import { E2E_PASSWORD, resetAdminState, signInWithOwnerPassword, waitForHydrated } from "./helpers";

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

function clearDemoRows(): void {
  withSystemDb((sqlite) => {
    sqlite
      .prepare(
        "delete from app_error_hits where id like 'demo-%' or error_id like 'demo-%' or user_id like 'demo-%'",
      )
      .run();
    sqlite
      .prepare("delete from app_errors where id like 'demo-%' or fingerprint like 'demo-%'")
      .run();
    sqlite.prepare("delete from activity_daily where user_id like 'demo-%'").run();
    sqlite
      .prepare("delete from activity_events where id like 'demo-%' or user_id like 'demo-%'")
      .run();
    sqlite
      .prepare("delete from login_events where id like 'demo-%' or user_id like 'demo-%'")
      .run();
    sqlite.prepare("delete from user_presence where user_id like 'demo-%'").run();
    sqlite.prepare("delete from agent_runs where id like 'demo-%' or user_id like 'demo-%'").run();
    sqlite
      .prepare("delete from job_runs_system where id like 'demo-%' or user_id like 'demo-%'")
      .run();
    sqlite
      .prepare("delete from email_outbox where id like 'demo-%' or user_id like 'demo-%'")
      .run();
    sqlite.prepare("delete from api_tokens where user_id like 'demo-%'").run();
    sqlite.prepare("delete from auth_tokens where user_id like 'demo-%'").run();
    sqlite.prepare("delete from user_credentials where user_id like 'demo-%'").run();
    sqlite.prepare("delete from users where id like 'demo-%'").run();
  });
}

function pruneNonOwnerUsers(): void {
  const rows = withSystemDb(
    (sqlite) =>
      sqlite.prepare("select id, db_path from users where role != 'owner'").all() as Array<{
        id: string;
        db_path: string;
      }>,
  );
  if (rows.length === 0) return;
  withSystemDb((sqlite) => {
    for (const row of rows) {
      for (const table of [
        "user_credentials",
        "auth_tokens",
        "api_tokens",
        "user_presence",
        "email_outbox",
      ]) {
        sqlite.prepare(`delete from ${table} where user_id = ?`).run(row.id);
      }
      sqlite.prepare("delete from users where id = ?").run(row.id);
    }
    sqlite.prepare("delete from user_presence").run();
    sqlite.prepare("delete from job_runs_system").run();
  });
  for (const row of rows) {
    const resolved = path.resolve(process.cwd(), row.db_path);
    const insideUsersDir = path.relative(USERS_DIR, resolved);
    if (insideUsersDir.startsWith("..") || path.isAbsolute(insideUsersDir)) continue;
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${resolved}${suffix}`, { force: true });
    }
  }
}

function ownerRow(): { id: string; email: string; role: string; status: string } {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare(
        "select id, email, role, status from users where role = 'owner' order by created_at limit 1",
      )
      .get() as { id: string; email: string; role: string; status: string } | undefined;
    if (!row) throw new Error("Owner account is missing from the e2e system database.");
    return row;
  });
}

function demoCounts() {
  return withSystemDb((sqlite) => {
    const count = (query: string) => (sqlite.prepare(query).get() as { c: number }).c;
    return {
      users: count("select count(*) as c from users where id like 'demo-%'"),
      presence: count("select count(*) as c from user_presence where user_id like 'demo-%'"),
      loginEvents: count(
        "select count(*) as c from login_events where id like 'demo-%' or user_id like 'demo-%'",
      ),
      activityEvents: count(
        "select count(*) as c from activity_events where id like 'demo-%' or user_id like 'demo-%'",
      ),
      activityDaily: count("select count(*) as c from activity_daily where user_id like 'demo-%'"),
      appErrors: count(
        "select count(*) as c from app_errors where id like 'demo-%' or fingerprint like 'demo-%'",
      ),
      appErrorHits: count(
        "select count(*) as c from app_error_hits where id like 'demo-%' or error_id like 'demo-%' or user_id like 'demo-%'",
      ),
      agentRuns: count(
        "select count(*) as c from agent_runs where id like 'demo-%' or user_id like 'demo-%'",
      ),
      jobRuns: count(
        "select count(*) as c from job_runs_system where id like 'demo-%' or user_id like 'demo-%'",
      ),
      emailOutbox: count(
        "select count(*) as c from email_outbox where id like 'demo-%' or user_id like 'demo-%'",
      ),
    };
  });
}

function auditActions(): string[] {
  return withSystemDb((sqlite) =>
    (
      sqlite
        .prepare("select action from admin_audit where action like 'admin.demo.%'")
        .all() as Array<{ action: string }>
    ).map((row) => row.action),
  );
}

function demoUserFiles(): string[] {
  if (!fs.existsSync(USERS_DIR)) return [];
  return fs
    .readdirSync(USERS_DIR)
    .filter((name) => name.startsWith("demo-") && name.endsWith(".db"));
}

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `admin-demo-${prefix}-${stamp}@admin-demo-${stamp}.example.com`;
}

async function freshOwnerLogin(page: Page): Promise<void> {
  await page.context().clearCookies();
  await signInWithOwnerPassword(page, E2E_PASSWORD);
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function createMember(
  browser: Browser,
  baseURL: string,
  email: string,
): Promise<{ context: BrowserContext; id: string }> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET, name: "Demo Test Member" },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  return { context, id: body.user.id };
}

async function cleanupMember(context: BrowserContext, id: string): Promise<void> {
  await context.close();
  withSystemDb((sqlite) => {
    sqlite.prepare("delete from users where id = ?").run(id);
    sqlite.prepare("delete from user_credentials where user_id = ?").run(id);
    sqlite.prepare("delete from auth_tokens where user_id = ?").run(id);
    sqlite.prepare("delete from api_tokens where user_id = ?").run(id);
    sqlite.prepare("delete from user_presence where user_id = ?").run(id);
  });
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(path.join(USERS_DIR, `${id}.db${suffix}`), { force: true });
  }
}

async function numericValue(page: Page, testId: string): Promise<number> {
  const text = await page.getByTestId(testId).innerText();
  const match = text.match(/\d[\d,]*/);
  return match ? Number(match[0].replace(/,/g, "")) : 0;
}

test.beforeEach(() => {
  resetAdminState();
  clearDemoRows();
  pruneNonOwnerUsers();
  withSystemDb((sqlite) => {
    sqlite.prepare("delete from auth_attempts").run();
  });
});

test.afterEach(() => {
  resetAdminState();
  clearDemoRows();
});

test("owner loads demo data, sees every admin view populated, then removes it", async ({
  page,
}) => {
  test.setTimeout(240_000);
  const ownerBefore = ownerRow();
  await freshOwnerLogin(page);

  await page.goto("/admin");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
  const hint = page.getByTestId("admin-demo-hint");
  await expect(hint).toBeVisible();
  await expect(hint).toContainText("No real users yet");
  await page.getByTestId("admin-demo-hint-load").click();
  const hintDialog = page.getByRole("dialog");
  await expect(hintDialog).toBeVisible();
  await expect(hintDialog.getByTestId("demo-confirm-effect")).toHaveText(
    "Adds 12 sample members and their activity. Real accounts are never touched.",
  );
  await hintDialog.getByRole("button", { name: "Cancel" }).click();
  await expect(hintDialog).toBeHidden();
  expect(demoCounts().users).toBe(0);

  await page.goto("/admin/system");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "System", level: 1 })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Demo data", exact: true })).toBeVisible();
  await expect(page.getByTestId("system-demo-warning")).toHaveText(
    "For testing only, remove before launch",
  );
  await expect(page.getByTestId("system-demo-badge")).toHaveText("Not loaded");
  await expect(page.getByTestId("system-demo-status")).toContainText("No demo data is loaded");
  await expect(page.getByTestId("system-demo-remove")).toBeDisabled();

  await page.getByTestId("system-demo-load").click();
  const loadDialog = page.getByRole("dialog");
  await expect(loadDialog).toBeVisible();
  await expect(loadDialog.getByTestId("demo-confirm-effect")).toHaveText(
    "Adds 12 sample members and their activity. Real accounts are never touched.",
  );
  await loadDialog.getByTestId("system-demo-load-confirm").click();
  await expect(page.getByTestId("system-demo-badge")).toHaveText("Loaded", { timeout: 20_000 });
  await expect(page.getByTestId("system-demo-status")).toContainText("12 sample members");
  await expect(page.getByTestId("system-demo-remove")).toBeEnabled();
  const banner = page.getByTestId("admin-demo-banner");
  await expect(banner).toBeVisible();
  await expect(banner).toContainText("Demo data is loaded");

  const loadedCounts = demoCounts();
  expect(loadedCounts.users).toBe(12);
  expect(loadedCounts.presence).toBe(12);
  expect(loadedCounts.appErrors).toBeGreaterThanOrEqual(8);
  expect(loadedCounts.appErrors).toBeLessThanOrEqual(10);
  expect(loadedCounts.agentRuns).toBeGreaterThan(0);
  expect(loadedCounts.emailOutbox).toBeGreaterThanOrEqual(3);
  expect(loadedCounts.activityEvents).toBeGreaterThan(100);
  expect(demoUserFiles()).toEqual([]);
  expect(auditActions()).toContain("admin.demo.seed");

  await page.goto("/admin/users");
  await waitForHydrated(page);
  await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();
  await expect(page.getByTestId("admin-demo-banner")).toBeVisible();
  await page.getByLabel("Search name or email").fill("demo.lifevels.invalid");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/q=demo\.lifevels\.invalid/);
  const userRows = page.getByTestId("admin-user-row");
  await expect(userRows).toHaveCount(12);
  await expect(userRows.first()).toContainText("@demo.lifevels.invalid");
  await page.getByLabel("Status").selectOption("disabled");
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(userRows).toHaveCount(1);

  await page.goto("/admin");
  await waitForHydrated(page);
  await expect(page.getByTestId("admin-demo-banner")).toBeVisible();
  await expect(page.getByTestId("admin-demo-hint")).toHaveCount(0);
  expect(await numericValue(page, "admin-stat-total-users")).toBe(13);
  expect(await numericValue(page, "admin-stat-active-now")).toBeGreaterThanOrEqual(3);
  expect(await numericValue(page, "admin-stat-signups")).toBeGreaterThan(0);
  expect(await numericValue(page, "admin-stat-dau")).toBeGreaterThan(0);
  expect(await numericValue(page, "admin-stat-wau")).toBeGreaterThan(0);
  expect(await numericValue(page, "admin-stat-mau")).toBeGreaterThan(0);
  const onlineDemo = page
    .getByTestId("admin-online-user")
    .filter({ hasText: "@demo.lifevels.invalid" });
  await expect(onlineDemo).toHaveCount(3);

  await page.goto("/admin/errors");
  await waitForHydrated(page);
  await expect(page.getByTestId("admin-demo-banner")).toBeVisible();
  await expect(page.getByTestId("admin-error-row")).toHaveCount(loadedCounts.appErrors);
  await expect(page.getByTestId("admin-error-row").filter({ hasText: "Regressed" })).toHaveCount(1);
  await expect(page.getByTestId("admin-errors-open")).not.toContainText(/^Open\s*0$/);

  await page.goto("/admin/agent-logs");
  await waitForHydrated(page);
  await expect(page.getByTestId("admin-demo-banner")).toBeVisible();
  await expect(page.getByTestId("agent-run-row").first()).toBeVisible();
  await expect(page.locator("body")).toContainText("gpt-4o-mini");
  await expect(page.locator("body")).toContainText("claude-sonnet-4");

  await page.goto("/admin/activity");
  await waitForHydrated(page);
  await expect(page.getByTestId("admin-demo-banner")).toBeVisible();
  await expect(page.getByTestId("activity-feed-row").first()).toBeVisible();
  await expect(page.getByTestId("activity-feed")).toContainText("@demo.lifevels.invalid");

  await page.goto("/admin/system");
  await waitForHydrated(page);
  await expect(page.getByTestId("system-demo-badge")).toHaveText("Loaded");
  await page.getByTestId("system-demo-remove").click();
  const removeDialog = page.getByRole("dialog");
  await expect(removeDialog).toBeVisible();
  await expect(removeDialog.getByTestId("demo-confirm-effect")).toContainText(
    "Real accounts and their data are never touched.",
  );
  await removeDialog.getByTestId("system-demo-remove-confirm").click();
  await expect(page.getByTestId("system-demo-badge")).toHaveText("Not loaded", { timeout: 20_000 });
  await expect(page.getByTestId("system-demo-status")).toContainText("No demo data is loaded");
  await expect(page.getByTestId("admin-demo-banner")).toHaveCount(0);

  for (const [key, value] of Object.entries(demoCounts())) {
    expect(value, `${key} demo rows removed`).toBe(0);
  }
  expect(demoUserFiles()).toEqual([]);
  const ownerAfter = ownerRow();
  expect(ownerAfter).toEqual(ownerBefore);
  const actionsAfterRemove = auditActions();
  expect(actionsAfterRemove).toEqual(
    expect.arrayContaining(["admin.demo.seed", "admin.demo.remove"]),
  );

  await page.goto("/admin");
  await waitForHydrated(page);
  await expect(page.getByTestId("admin-demo-hint")).toBeVisible();
  expect(await numericValue(page, "admin-stat-total-users")).toBe(1);
});

test("member gets 404 on the admin system page and cannot trigger demo actions", async ({
  browser,
  baseURL,
}) => {
  const member = await createMember(browser, baseURL!, uniqueEmail("member"));
  try {
    const pageResponse = await member.context.request.get("/admin/system", {
      maxRedirects: 0,
    });
    expect(pageResponse.status()).toBe(404);

    for (const route of ["/admin/system", "/admin", "/admin/users"]) {
      const response = await member.context.request.post(route, {
        form: { confirm: "load" },
        maxRedirects: 0,
      });
      expect(response.status(), `member POST ${route}`).toBe(404);
    }
    expect(demoCounts().users).toBe(0);
    expect(auditActions()).toEqual([]);
  } finally {
    await cleanupMember(member.context, member.id);
  }
});

test("demo data section passes axe at 1280 and 390 in light and dark", async ({ page }) => {
  test.setTimeout(240_000);
  await freshOwnerLogin(page);
  await page.goto("/admin/system");
  await waitForHydrated(page);
  await page.getByTestId("system-demo-load").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByTestId("system-demo-load-confirm").click();
  await expect(page.getByTestId("system-demo-badge")).toHaveText("Loaded", { timeout: 20_000 });

  for (const theme of ["light", "dark"] as const) {
    for (const width of [1280, 390] as const) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
      await page.evaluate((value) => {
        try {
          window.localStorage.setItem("theme", value);
        } catch {
          // storage unavailable
        }
      }, theme);
      await page.goto("/admin/system", { waitUntil: "load" });
      await waitForHydrated(page);
      await waitForRouteReady(page, theme);
      await expect(page.getByRole("heading", { name: "Demo data", exact: true })).toBeVisible();
      await expect(page.getByTestId("system-demo-panel")).toBeVisible();
      await injectAxe(page);
      const findings = await collectAxeFindings(page);
      expect(findings, `${theme} @ ${width}px`).toEqual([]);
      if (width === 390) {
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth > window.innerWidth + 1,
        );
        expect(overflow, "demo section horizontal overflow").toBe(false);
      }
    }
  }
});
