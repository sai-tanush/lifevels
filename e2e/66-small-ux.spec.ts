import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { E2E_PASSWORD, signInWithOwnerPassword } from "./helpers";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const ONBOARDING_SESSION_KEY = "planner:onboarding-finished";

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

type FreshUser = {
  id: string;
  email: string;
  context: BrowserContext;
  page: Page;
};

const trackedUserIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `${prefix}-${stamp}@example.com`;
}

function userDbPath(userId: string): string {
  return path.join(USERS_DIR, `${userId}.db`);
}

async function signInFresh(
  browser: Browser,
  baseURL: string,
  email: string,
  name: string,
): Promise<FreshUser> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET, name },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string; email: string } };
  trackedUserIds.add(body.user.id);
  const page = await context.newPage();
  return { id: body.user.id, email: body.user.email, context, page };
}

function execUserSql(userId: string, sql: string, ...params: unknown[]) {
  const sqlite = new Database(userDbPath(userId));
  try {
    sqlite.pragma("busy_timeout = 5000");
    sqlite.prepare(sql).run(...params);
  } finally {
    sqlite.close();
  }
}

async function skipOnboardingFor(context: BrowserContext, userId: string): Promise<void> {
  const init = await context.request.get("/api/export/json");
  expect(init.status(), "initialize fresh member database").toBe(200);
  execUserSql(
    userId,
    "insert into settings (key, value, updated_at) values ('onboarding.status', 'skipped', ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
    Date.now(),
  );
}

test.afterAll(() => {
  if (trackedUserIds.size === 0) return;
  if (fs.existsSync(SYSTEM_DB_PATH)) {
    const sqlite = new Database(SYSTEM_DB_PATH);
    try {
      sqlite.pragma("busy_timeout = 5000");
      const remove = sqlite.prepare("delete from users where id = ?");
      for (const id of trackedUserIds) remove.run(id);
    } catch {
      // best effort cleanup
    } finally {
      sqlite.close();
    }
  }
  for (const id of trackedUserIds) {
    for (const suffix of ["", "-wal", "-shm"]) {
      fs.rmSync(`${userDbPath(id)}${suffix}`, { force: true });
    }
  }
});

const OWNER_CONTENT_TABLES = [
  "goals",
  "tasks",
  "daily_entries",
  "wins",
  "reviews",
  "trackers",
  "tracker_logs",
  "body_metrics",
  "learning_fields",
  "learning_items",
  "learning_sessions",
  "learning_notes",
  "fin_accounts",
  "fin_pockets",
  "fin_transfers",
  "transactions",
  "budgets",
  "recurring_transactions",
  "inv_holdings",
  "inv_valuations",
  "savings_goals",
  "savings_entries",
  "workouts",
  "workout_sets",
  "personal_records",
  "quests",
  "xp_events",
  "achievements",
  "integrations",
  "calendar_events_cache",
  "push_subscriptions",
  "reminder_settings",
  "job_runs",
  "external_activities",
  "alert_inbox",
  "agent_actions",
  "agent_messages",
  "agent_usage",
  "categorize_rules",
];

const SEEDED_AREA_SQL = "('Health', 'Career', 'Finance', 'Learning', 'Hobbies', 'Relationships')";

type OwnerSnapshot = {
  tables: Array<{ table: string; rows: Array<Record<string, unknown>> }>;
  customAreas: Array<Record<string, unknown>>;
  statusRow: { key: string; value: string; updated_at: number } | null;
};

function withOwnerDb<T>(fn: (sqlite: Database.Database) => T): T {
  const sqlite = new Database(DATABASE_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

function snapshotAndClearOwnerContent(): OwnerSnapshot {
  return withOwnerDb((sqlite) => {
    const snapshots: Array<{ table: string; rows: Array<Record<string, unknown>> }> = [];
    const existing = new Set(
      (
        sqlite.prepare("select name from sqlite_master where type = 'table'").all() as Array<{
          name: string;
        }>
      ).map((row) => row.name),
    );
    sqlite.pragma("foreign_keys = OFF");
    for (const table of OWNER_CONTENT_TABLES) {
      if (!existing.has(table)) continue;
      const rows = sqlite.prepare(`select * from "${table}"`).all() as Array<
        Record<string, unknown>
      >;
      if (rows.length > 0) snapshots.push({ table, rows });
      sqlite.prepare(`delete from "${table}"`).run();
    }
    const customAreas = sqlite
      .prepare(`select * from areas where name not in ${SEEDED_AREA_SQL}`)
      .all() as Array<Record<string, unknown>>;
    sqlite.prepare(`delete from areas where name not in ${SEEDED_AREA_SQL}`).run();
    const statusRow =
      (sqlite
        .prepare("select key, value, updated_at from settings where key = 'onboarding.status'")
        .get() as { key: string; value: string; updated_at: number } | undefined) ?? null;
    sqlite.prepare("delete from settings where key = 'onboarding.status'").run();
    sqlite.pragma("foreign_keys = ON");
    return { tables: snapshots, customAreas, statusRow };
  });
}

function restoreOwnerContent(snapshot: OwnerSnapshot): void {
  withOwnerDb((sqlite) => {
    sqlite.pragma("foreign_keys = OFF");
    for (const { table, rows } of snapshot.tables) {
      const columns = Object.keys(rows[0] ?? {});
      if (columns.length === 0) continue;
      const placeholders = columns.map(() => "?").join(", ");
      const insert = sqlite.prepare(
        `insert into "${table}" (${columns.map((column) => `"${column}"`).join(", ")}) values (${placeholders})`,
      );
      for (const row of rows) insert.run(...columns.map((column) => row[column]));
    }
    for (const area of snapshot.customAreas) {
      const columns = Object.keys(area);
      if (columns.length === 0) continue;
      const placeholders = columns.map(() => "?").join(", ");
      sqlite
        .prepare(
          `insert into areas (${columns.map((column) => `"${column}"`).join(", ")}) values (${placeholders})`,
        )
        .run(...columns.map((column) => area[column]));
    }
    if (snapshot.statusRow) {
      sqlite
        .prepare(
          "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
        )
        .run(snapshot.statusRow.key, snapshot.statusRow.value, snapshot.statusRow.updated_at);
    }
    sqlite.pragma("foreign_keys = ON");
  });
}

async function loginOwner(page: Page): Promise<void> {
  await page.goto("/login");
  const toggle = page.getByRole("button", { name: "Owner password" });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  const panel = page.locator("#owner-password-panel");
  await expect(panel).toBeVisible();
  await panel.getByLabel("Owner password", { exact: true }).fill(E2E_PASSWORD);
  await panel.getByRole("button", { name: "Sign in with owner password" }).click();
}

test("data settings label is role-aware for members and the owner", async ({
  browser,
  baseURL,
  page,
}) => {
  const ownerPage = page;
  await ownerPage.setViewportSize({ width: 1600, height: 900 });
  await ownerPage.goto("/settings/data");
  await expect(ownerPage).toHaveTitle(/^Data & backups · Lifevels$/);
  await expect(ownerPage.getByRole("heading", { name: "Data & backups", level: 1 })).toBeVisible();
  await expect(
    ownerPage
      .getByRole("navigation", { name: "Settings sections" })
      .getByRole("link", { name: "Data & backups", exact: true }),
  ).toBeVisible();
  await ownerPage.keyboard.press("Control+k");
  const ownerPalette = ownerPage.getByRole("dialog", { name: "Command menu" });
  await expect(ownerPalette).toBeVisible();
  await ownerPalette.getByPlaceholder("Search pages or run a command…").fill("Data");
  await expect(ownerPalette.getByRole("option", { name: /Data & backups/ })).toBeVisible();
  await expect(ownerPalette.getByRole("option", { name: /^Data\b(?! & backups)/ })).toHaveCount(0);
  await ownerPage.keyboard.press("Escape");
  await expect(ownerPalette).toBeHidden();

  const member = await signInFresh(browser, baseURL!, uniqueEmail("data-member"), "Data Member");
  try {
    await skipOnboardingFor(member.context, member.id);
    const memberPage = member.page;
    await memberPage.setViewportSize({ width: 1600, height: 900 });
    await memberPage.goto("/settings/data");
    await expect(memberPage).toHaveTitle(/^Data · Lifevels$/);
    await expect(memberPage.getByRole("heading", { name: "Data", level: 1 })).toBeVisible();
    await expect(memberPage.getByText("Export your data.", { exact: true })).toBeVisible();
    const nav = memberPage.getByRole("navigation", { name: "Settings sections" });
    await expect(nav.getByRole("link", { name: "Data", exact: true })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Data & backups", exact: true })).toHaveCount(0);
    await memberPage.keyboard.press("Control+k");
    const palette = memberPage.getByRole("dialog", { name: "Command menu" });
    await expect(palette).toBeVisible();
    await palette.getByPlaceholder("Search pages or run a command…").fill("Data");
    await expect(palette.getByRole("option", { name: /^Data\b(?! & backups)/ })).toBeVisible();
    await expect(palette.getByRole("option", { name: /Data & backups/ })).toHaveCount(0);
  } finally {
    await member.context.close();
  }
});

test("a wizard-picked Reading tracker completes the checklist tracker item", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const user = await signInFresh(browser, baseURL!, uniqueEmail("reading"), "Reading Member");
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    const next = () => page.getByRole("button", { name: "Next", exact: true }).click();
    await next();
    await expect(page.getByText("Step 2 of 7")).toBeVisible();
    await next();
    await expect(page.getByText("Step 3 of 7")).toBeVisible();
    await next();
    await expect(page.getByText("Step 4 of 7")).toBeVisible();
    const trackerGroup = page.getByRole("group", { name: "Trackers" });
    await trackerGroup.getByRole("button", { name: /Reading/ }).click();
    await next();
    await expect(page.getByText("Step 5 of 7")).toBeVisible();
    await next();
    await expect(page.getByText("Step 6 of 7")).toBeVisible();
    await next();
    await expect(page.getByText("Step 7 of 7")).toBeVisible();
    await page.getByRole("button", { name: "Open dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    const checklist = page.getByRole("region", { name: "Getting started" });
    await expect(checklist).toBeVisible();
    const row = checklist.locator("li", { hasText: "Create a tracker" });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Done");
  } finally {
    await user.context.close();
  }
});

test("legacy seeded trackers stay ignored until a user tracker is added", async ({
  browser,
  baseURL,
}) => {
  const user = await signInFresh(browser, baseURL!, uniqueEmail("legacy"), "Legacy Member");
  try {
    const init = await user.context.request.get("/api/export/json");
    expect(init.status()).toBe(200);
    const legacyAt = Date.now() - 60_000;
    execUserSql(
      user.id,
      "insert into settings (key, value, updated_at) values ('onboarding.status', 'skipped', ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
      Date.now(),
    );
    execUserSql(
      user.id,
      "insert into settings (key, value, updated_at) values ('system.seeded_at', ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
      new Date(Date.now() - 30_000).toISOString(),
      Date.now(),
    );
    for (const [index, name] of ["Badminton", "Reading", "Meditation"].entries()) {
      execUserSql(
        user.id,
        "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
        `legacy-${index}`,
        name,
        name === "Badminton" ? "duration" : name === "Reading" ? "count" : "bool",
        index + 1,
        legacyAt,
        legacyAt,
      );
    }
    const { page } = user;
    await page.goto("/dashboard");
    const checklist = page.getByRole("region", { name: "Getting started" });
    await expect(checklist).toBeVisible();
    const row = checklist.locator("li", { hasText: "Create a tracker" });
    await expect(row).toBeVisible();
    await expect(row).not.toContainText("Done");

    execUserSql(
      user.id,
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
      "user-tracker",
      "Water",
      "count",
      4,
      legacyAt + 1_000,
      legacyAt + 1_000,
    );
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(
      page
        .getByRole("region", { name: "Getting started" })
        .locator("li", { hasText: "Create a tracker" }),
    ).toContainText("Done");
  } finally {
    await user.context.close();
  }
});

test("signing out and loading signed-out pages clear the onboarding session marker", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  try {
    const page = await context.newPage();
    await signInWithOwnerPassword(page, E2E_PASSWORD);
    await expect(page).toHaveURL(/\/dashboard$/);
    await page.evaluate((key) => sessionStorage.setItem(key, "1"), ONBOARDING_SESSION_KEY);
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login$/);
    expect(
      await page.evaluate((key) => sessionStorage.getItem(key), ONBOARDING_SESSION_KEY),
    ).toBeNull();

    await page.evaluate((key) => sessionStorage.setItem(key, "1"), ONBOARDING_SESSION_KEY);
    await page.reload();
    await expect
      .poll(() => page.evaluate((key) => sessionStorage.getItem(key), ONBOARDING_SESSION_KEY))
      .toBeNull();
  } finally {
    await context.close();
  }
});

test("a genuinely empty owner database goes to the welcome wizard", async ({
  browser,
  baseURL,
}) => {
  const snapshot = snapshotAndClearOwnerContent();
  try {
    const freshContext = await browser.newContext({
      baseURL,
      viewport: { width: 1280, height: 900 },
      storageState: { cookies: [], origins: [] },
    });
    try {
      const freshPage = await freshContext.newPage();
      await loginOwner(freshPage);
      await expect(freshPage).toHaveURL(/\/welcome$/);
      await expect(freshPage.getByText("Step 1 of 7")).toBeVisible();
    } finally {
      await freshContext.close();
    }
  } finally {
    restoreOwnerContent(snapshot);
  }

  const existingContext = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  try {
    const existingPage = await existingContext.newPage();
    await loginOwner(existingPage);
    await expect(existingPage).toHaveURL(/\/dashboard$/);
    await expect(existingPage.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  } finally {
    await existingContext.close();
  }
});
