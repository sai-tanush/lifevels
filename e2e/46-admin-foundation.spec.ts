import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import {
  collectAxeFindings,
  injectAxe,
  waitForRouteReady,
} from "../scripts/ui-audit/checks";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";

const DB_PATH = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
const SYSTEM_DB_PATH = process.env.SYSTEM_DATABASE_PATH?.trim()
  ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
  : DB_PATH.replace(/\.db$/i, ".system.db");

type SystemDb = Database.Database;

function withSystemDb<T>(fn: (sqlite: SystemDb) => T): T {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `admin-${prefix}-${stamp}@example.com`;
}

function maskedEmail(email: string): string {
  const [local, domain] = email.split("@");
  return `${local.slice(0, 1)}***@${domain}`;
}

function ownerRow(): { id: string; email: string } {
  return withSystemDb((sqlite) => {
    const row = sqlite
      .prepare("select id, email from users where role = 'owner' order by created_at limit 1")
      .get() as { id: string; email: string } | undefined;
    if (!row) throw new Error("Owner account is missing from the e2e system database.");
    return row;
  });
}

function seedAuditEntry(input: {
  actorId: string;
  action: string;
  targetType: string;
  targetId: string;
  detailJson?: string;
  createdAt?: number;
}): void {
  withSystemDb((sqlite) => {
    sqlite
      .prepare(
        `insert into admin_audit
          (id, actor_id, action, target_type, target_id, detail_json, created_at)
         values (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        crypto.randomUUID(),
        input.actorId,
        input.action,
        input.targetType,
        input.targetId,
        input.detailJson ?? "{}",
        input.createdAt ?? Date.now(),
      );
  });
}

type Member = { context: BrowserContext; page: Page; id: string; email: string };

async function createMember(browser: Browser, baseURL: string, email: string): Promise<Member> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string } };
  const page = await context.newPage();
  return { context, page, id: body.user.id, email };
}

test("owner opens /admin, sees himself online, navigates every section, and searches the audit log", async ({
  page,
}) => {
  const owner = ownerRow();
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const action = `e2e.audit.${suffix}`;
  const targetId = `e2e-target-${suffix}`;
  seedAuditEntry({
    actorId: owner.id,
    action,
    targetType: "system",
    targetId,
    detailJson: JSON.stringify({ note: "metadata only" }),
  });

  const response = await page.goto("/admin");
  expect(response?.status()).toBe(200);
  expect(response?.headers()["cache-control"]).toContain("no-store");
  expect(response?.headers()["x-robots-tag"]).toContain("noindex");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();

  for (const testId of [
    "admin-stat-total-users",
    "admin-stat-active-now",
    "admin-stat-signups",
    "admin-stat-failed",
  ]) {
    await expect(page.getByTestId(testId)).toBeVisible();
  }

  await expect(page.getByTestId("admin-online-user").first()).toContainText(
    maskedEmail(owner.email),
  );

  const nav = page.locator('aside[aria-label="Admin navigation"]');
  const sections: Array<{ label: string; url: RegExp; heading: string }> = [
    { label: "Users", url: /\/admin\/users$/, heading: "Users" },
    { label: "Activity", url: /\/admin\/activity$/, heading: "Activity" },
    { label: "Errors", url: /\/admin\/errors$/, heading: "Errors" },
    { label: "Agent logs", url: /\/admin\/agent-logs$/, heading: "Agent logs" },
    { label: "System", url: /\/admin\/system$/, heading: "System" },
  ];
  for (const section of sections) {
    await nav.getByRole("link", { name: section.label }).click();
    await expect(page).toHaveURL(section.url);
    await expect(page.getByRole("heading", { name: section.heading, level: 1 })).toBeVisible();
    await expect(page.getByText("Coming in a later phase")).toBeVisible();
  }

  await nav.getByRole("link", { name: "Audit log" }).click();
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(page.getByRole("heading", { name: "Audit log", level: 1 })).toBeVisible();

  await page.goto(`/admin/audit?action=${encodeURIComponent(action)}`);
  await expect(page.getByRole("heading", { name: "Audit log", level: 1 })).toBeVisible();
  const row = page.locator("tr", { hasText: action }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText(targetId);
  await expect(row).toContainText("Owner");

  await nav.getByRole("link", { name: "Overview" }).click();
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
});

test("the admin overview passes axe", async ({ page }) => {
  await page.goto("/admin");
  await waitForRouteReady(page, "light");
  await injectAxe(page);
  const findings = await collectAxeFindings(page);
  expect(findings).toEqual([]);
});

test("a member gets a plain 404 on every admin page and admin API", async ({
  browser,
  baseURL,
}) => {
  const member = await createMember(browser, baseURL!, uniqueEmail("member"));
  try {
    for (const route of ["/admin", "/admin/users", "/admin/audit"]) {
      const response = await member.page.goto(route);
      expect(response?.status(), `${route} status`).toBe(404);
      await expect(member.page.locator("body")).not.toContainText("Overview");
      await expect(member.page.locator("body")).not.toContainText("Online now");
    }
    const api = await member.context.request.get("/api/admin/anything");
    expect(api.status()).toBe(404);
    expect(api.headers()["cache-control"]).toContain("no-store");
    expect(await api.text()).toBe("Not found.");
  } finally {
    await member.context.close();
  }
});

test.describe("signed-out visitors", () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test("admin pages redirect to login and admin APIs require a session", async ({ page }) => {
    await page.goto("/admin?tab=1");
    await expect(page).toHaveURL(/\/login\?.*next=/);
    await expect(page.getByRole("heading", { name: "Welcome to Planvell" })).toBeVisible();

    const response = await page.request.get("/api/admin/anything", { maxRedirects: 0 });
    expect([301, 302, 303, 307, 308]).toContain(response.status());
    expect(response.headers()["location"]).toContain("/login");
  });
});

test("failed login shows in the overview card with reason and masked email, while the login message stays generic", async ({
  page,
  browser,
  baseURL,
}) => {
  const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const email = `fail-${suffix}@admin-e2e-${suffix}.example.com`;
  const masked = maskedEmail(email);

  const anonymous = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  try {
    const loginPage = await anonymous.newPage();
    await loginPage.goto("/login");
    await loginPage.getByLabel("Email").fill(email);
    await loginPage.getByLabel("Password", { exact: true }).fill("wrong-password-12345");
    await loginPage.getByRole("button", { name: "Sign in", exact: true }).click();
    await expect(loginPage.locator("#login-error")).toHaveText("Email or password is wrong.");
  } finally {
    await anonymous.close();
  }

  await page.goto("/admin");
  const card = page.getByTestId("admin-stat-failed");
  await expect(card).toContainText(masked);
  const failedRow = page
    .getByTestId("admin-failed-signin-row")
    .filter({ hasText: masked })
    .first();
  await expect(failedRow).toContainText("Wrong password");
});

test("admin pages work at 390px without horizontal overflow", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const response = await page.goto("/admin");
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Overview", level: 1 })).toBeVisible();

  const mobileNav = page.locator('header nav[aria-label="Admin sections"]');
  await expect(mobileNav).toBeVisible();
  const overviewOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(overviewOverflow, "overview horizontal overflow").toBe(false);

  await mobileNav.getByRole("link", { name: "Users" }).click();
  await expect(page).toHaveURL(/\/admin\/users$/);
  await expect(page.getByRole("heading", { name: "Users", level: 1 })).toBeVisible();
  await expect(page.getByText("Coming in a later phase")).toBeVisible();

  await mobileNav.getByRole("link", { name: "Audit log" }).click();
  await expect(page).toHaveURL(/\/admin\/audit$/);
  await expect(page.getByRole("heading", { name: "Audit log", level: 1 })).toBeVisible();
  const auditOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth + 1,
  );
  expect(auditOverflow, "audit horizontal overflow").toBe(false);
});
