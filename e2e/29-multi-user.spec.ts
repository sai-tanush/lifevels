import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { E2E_PASSWORD, uniqueName, waitForHydrated } from "./helpers";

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

type CreatedUser = { id: string; email: string; context: BrowserContext; page: Page };
type SeededData = {
  taskTitle: string;
  goalTitle: string;
  goalUrl: string;
  accountName: string;
  balanceText: string;
  accountUrl: string;
  holdingName: string;
  investmentUrl: string;
  weight: number;
};

const trackedUserIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `multi-${prefix}-${stamp}@example.com`;
}

function userDbPath(userId: string): string {
  return path.join(USERS_DIR, `${userId}.db`);
}

function systemUserExists(userId: string): boolean {
  if (!fs.existsSync(SYSTEM_DB_PATH)) return false;
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const row = sqlite.prepare("select id from users where id = ?").get(userId) as
      { id: string } | undefined;
    return Boolean(row);
  } finally {
    sqlite.close();
  }
}

function setDeletionScheduledAt(userId: string, timestampMs: number): void {
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    sqlite
      .prepare("update users set deletion_scheduled_at = ? where id = ?")
      .run(timestampMs, userId);
  } finally {
    sqlite.close();
  }
}

function accountDeletedMailCount(userId: string): number {
  if (!fs.existsSync(SYSTEM_DB_PATH)) return 0;
  const sqlite = new Database(SYSTEM_DB_PATH);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const row = sqlite
      .prepare(
        "select count(*) as count from email_outbox where template = 'account_deleted' and user_id = ?",
      )
      .get(userId) as { count: number };
    return Number(row.count);
  } finally {
    sqlite.close();
  }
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

async function signInUser(
  browser: Browser,
  baseURL: string,
  email: string,
  options: { skipOnboarding?: boolean } = {},
): Promise<CreatedUser> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string; email: string } };
  trackedUserIds.add(body.user.id);
  if (options.skipOnboarding !== false) {
    await skipOnboardingFor(context, body.user.id);
  }
  const page = await context.newPage();
  return { id: body.user.id, email: body.user.email, context, page };
}

async function seedUserData(
  page: Page,
  prefix: string,
  options: { balance: string; balanceText: string; weight: number },
): Promise<SeededData> {
  const taskTitle = uniqueName(`${prefix} Task`);
  await page.goto("/tasks?view=today");
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await page.getByLabel("Quick add task").fill(taskTitle);
  await page.getByLabel("Quick add task").press("Enter");
  await expect(page.getByText(taskTitle, { exact: true })).toBeVisible();
  await expect(page.getByLabel("Quick add task")).toBeEnabled();

  const goalTitle = uniqueName(`${prefix} Goal`);
  await page.goto("/goals");
  await expect(page.getByRole("heading", { name: "Goals", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "New goal" }).click();
  let dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Title").fill(goalTitle);
  await dialog.getByLabel("Level").selectOption("year");
  await dialog.getByLabel("Manual progress (%)").fill("50");
  await dialog.getByRole("button", { name: "Add goal" }).click();
  await expect(dialog).toBeHidden();
  const goalLink = page.getByRole("link", { name: new RegExp(goalTitle) });
  await expect(goalLink).toBeVisible();
  await goalLink.click();
  await expect(page.getByRole("heading", { name: goalTitle, level: 1 })).toBeVisible();
  const goalUrl = page.url();

  const accountName = uniqueName(`${prefix} Account`);
  await page.goto("/finance/accounts");
  await expect(page.getByRole("heading", { name: "Accounts", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add account" }).first().click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(accountName);
  await dialog.getByLabel("Type").selectOption({ label: "Savings" });
  await dialog.getByLabel("Opening balance (₹)").fill(options.balance);
  await dialog.getByRole("button", { name: "Add account" }).click();
  await expect(dialog).toBeHidden();
  const accountLink = page.getByRole("link", { name: new RegExp(accountName) });
  await expect(accountLink).toBeVisible();
  await expect(accountLink).toContainText(options.balanceText);
  await accountLink.click();
  await expect(page.getByRole("heading", { name: accountName, level: 1 })).toBeVisible();
  const accountUrl = page.url();

  const holdingName = uniqueName(`${prefix} Investment`);
  await page.goto("/finance/investments");
  await expect(page.getByRole("heading", { name: "Investments", level: 1 })).toBeVisible();
  await page.getByRole("button", { name: "Add investment" }).click();
  dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(holdingName);
  await dialog.getByLabel("Type").selectOption({ label: "Stocks" });
  await dialog.getByLabel("Platform").fill("Zerodha");
  await dialog.getByLabel("Already invested (₹)").fill("10000");
  await dialog.getByLabel("Current value (₹)").fill("12000");
  await dialog.getByRole("button", { name: "Add investment" }).click();
  await expect(dialog).toBeHidden();
  const holdingLink = page.getByRole("link", { name: holdingName });
  await expect(holdingLink).toBeVisible();
  await holdingLink.click();
  await expect(page.getByRole("heading", { name: holdingName, level: 1 })).toBeVisible();
  const investmentUrl = page.url();

  await page.goto("/gym");
  const awakening = page.getByRole("dialog", { name: "Hunter System awakening" });
  await expect(awakening).toBeVisible();
  await awakening.getByRole("button", { name: "Skip intro" }).click();
  await expect(awakening).toBeHidden();

  await page.goto("/gym/log");
  await page.getByRole("button", { name: "Start Push" }).click();
  await expect(page.getByRole("button", { name: "Finish" })).toBeVisible();
  await page.locator("#set-reps").fill("10");
  await page.locator("#set-weight").fill(String(options.weight));
  await page.getByRole("button", { name: "Set", exact: true }).click();
  await expect(page.getByText(`10 × ${options.weight} kg`).first()).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByRole("heading", { name: "Session Summary" })).toBeVisible();

  return {
    taskTitle,
    goalTitle,
    goalUrl,
    accountName,
    balanceText: options.balanceText,
    accountUrl,
    holdingName,
    investmentUrl,
    weight: options.weight,
  };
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

test("two users see only their own data and cannot open each other's detail pages", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(240_000);
  const url = baseURL!;
  const alpha = await signInUser(browser, url, uniqueEmail("alpha"));
  const beta = await signInUser(browser, url, uniqueEmail("beta"));

  try {
    const a = await seedUserData(alpha.page, "Alpha", {
      balance: "12345",
      balanceText: "₹12,345",
      weight: 41,
    });
    const b = await seedUserData(beta.page, "Beta", {
      balance: "67890",
      balanceText: "₹67,890",
      weight: 72,
    });

    // Each user sees their own dashboard data and none of the other's.
    await alpha.page.goto("/dashboard");
    await expect(alpha.page.locator("body")).toContainText(a.goalTitle);
    await expect(alpha.page.locator("body")).not.toContainText(b.taskTitle);
    await expect(alpha.page.locator("body")).not.toContainText(b.goalTitle);
    await beta.page.goto("/dashboard");
    await expect(beta.page.locator("body")).toContainText(b.goalTitle);
    await expect(beta.page.locator("body")).not.toContainText(a.taskTitle);
    await expect(beta.page.locator("body")).not.toContainText(a.goalTitle);

    for (const user of [
      { page: alpha.page, mine: a, theirs: b },
      { page: beta.page, mine: b, theirs: a },
    ]) {
      const { page, mine, theirs } = user;

      await page.goto("/tasks?view=today");
      await expect(page.locator("body")).toContainText(mine.taskTitle);
      await expect(page.locator("body")).not.toContainText(theirs.taskTitle);

      await page.goto("/goals");
      await expect(page.locator("body")).toContainText(mine.goalTitle);
      await expect(page.locator("body")).not.toContainText(theirs.goalTitle);

      await page.goto("/finance");
      await expect(page.getByTestId("net-worth-tile")).toBeVisible();
      for (const text of [
        theirs.taskTitle,
        theirs.goalTitle,
        theirs.accountName,
        theirs.holdingName,
      ]) {
        await expect(page.locator("body")).not.toContainText(text);
      }

      await page.goto("/finance/accounts");
      await expect(page.locator("body")).toContainText(mine.accountName);
      await expect(page.locator("body")).toContainText(mine.balanceText);
      await expect(page.locator("body")).not.toContainText(theirs.accountName);

      await page.goto("/analytics");
      await expect(page.getByRole("heading", { name: "Analytics", level: 1 })).toBeVisible();
      for (const text of [
        theirs.taskTitle,
        theirs.goalTitle,
        theirs.accountName,
        theirs.holdingName,
      ]) {
        await expect(page.locator("body")).not.toContainText(text);
      }

      await page.goto("/gym/records");
      await expect(page.getByRole("heading", { name: "Records", level: 1 })).toBeVisible();
      await expect(page.locator("body")).toContainText(`${mine.weight} kg`);
      await expect(page.locator("body")).not.toContainText(`${theirs.weight} kg`);

      const exportResponse = await user.page.context().request.get("/api/export/json");
      expect(exportResponse.status()).toBe(200);
      expect(exportResponse.headers()["content-disposition"]).toMatch(
        /attachment; filename="lifevels-export-.*\.json"/,
      );
      const data = (await exportResponse.json()) as {
        app?: string;
        tables?: Record<string, unknown[]>;
      };
      expect(data.app).toBe("Lifevels");
      const raw = JSON.stringify(data);
      for (const text of [mine.taskTitle, mine.goalTitle, mine.accountName, mine.holdingName]) {
        expect(raw).toContain(text);
      }
      for (const text of [
        theirs.taskTitle,
        theirs.goalTitle,
        theirs.accountName,
        theirs.holdingName,
      ]) {
        expect(raw).not.toContain(text);
      }
    }

    // B cannot open A's goal, account or investment detail pages.
    for (const detailUrl of [a.goalUrl, a.accountUrl, a.investmentUrl]) {
      const response = await beta.page.goto(detailUrl);
      // Loading boundaries can stream the shell with a 200 before notFound(),
      // so require the not-found page and no data rather than only the status.
      expect([200, 404], `cross-user ${detailUrl}`).toContain(response?.status());
      await expect(beta.page.locator("body")).toContainText(/could not be found|404/i);
      await expect(beta.page.locator("body")).not.toContainText(a.goalTitle);
      await expect(beta.page.locator("body")).not.toContainText(a.accountName);
      await expect(beta.page.locator("body")).not.toContainText(a.holdingName);
      await expect(beta.page.getByRole("heading", { name: "Profile" })).toHaveCount(0);
    }

    // A spoofed x-lifevels-user header is ignored in favour of the session.
    const spoofMe = await beta.context.request.get("/api/auth/me", {
      headers: { "x-lifevels-user": alpha.id },
    });
    expect(spoofMe.status()).toBe(200);
    expect((await spoofMe.json()) as { id: string; email: string }).toMatchObject({
      id: beta.id,
      email: beta.email,
    });
    const spoofExport = await beta.context.request.get("/api/export/json", {
      headers: { "x-lifevels-user": alpha.id },
    });
    expect(spoofExport.status()).toBe(200);
    const spoofRaw = await spoofExport.text();
    expect(spoofRaw).toContain(b.taskTitle);
    expect(spoofRaw).not.toContain(a.taskTitle);
  } finally {
    await alpha.context.close();
    await beta.context.close();
  }
});

test("a signed-out client gets 401 or a login redirect from protected APIs, even with x-lifevels-user", async ({
  browser,
  baseURL,
}) => {
  const context = await browser.newContext({
    baseURL: baseURL!,
    storageState: { cookies: [], origins: [] },
  });
  const routes: Array<{ method: "GET" | "POST" | "DELETE"; path: string }> = [
    { method: "GET", path: "/api/export/json" },
    { method: "GET", path: "/api/export/csv" },
    { method: "POST", path: "/api/push/subscribe" },
    { method: "DELETE", path: "/api/push/subscribe" },
    { method: "POST", path: "/api/push/test" },
  ];
  try {
    for (const route of routes) {
      const response = await context.request.fetch(route.path, {
        method: route.method,
        maxRedirects: 0,
        headers: { "x-lifevels-user": "spoofed-user" },
      });
      const status = response.status();
      const location = response.headers()["location"] ?? "";
      const redirected = [301, 302, 303, 307, 308].includes(status) && location.includes("/login");
      expect(
        status === 401 || redirected,
        `${route.method} ${route.path} -> ${status} ${location}`,
      ).toBe(true);
    }
  } finally {
    await context.close();
  }
});

test("deleting an account removes its file and lets the user sign up fresh without touching another user", async ({
  browser,
  baseURL,
  page: ownerPage,
}) => {
  test.setTimeout(180_000);
  const url = baseURL!;
  const alpha = await signInUser(browser, url, uniqueEmail("delete-alpha"));
  const beta = await signInUser(browser, url, uniqueEmail("delete-beta"));
  const betaEmail = beta.email;
  const betaOldId = beta.id;

  try {
    const alphaTask = uniqueName("Alpha Keep Task");
    await alpha.page.goto("/tasks?view=today");
    await alpha.page.getByLabel("Quick add task").fill(alphaTask);
    await alpha.page.getByLabel("Quick add task").press("Enter");
    await expect(alpha.page.getByText(alphaTask, { exact: true })).toBeVisible();
    await expect(alpha.page.getByLabel("Quick add task")).toBeEnabled();
    const alphaGoal = uniqueName("Alpha Keep Goal");
    await alpha.page.goto("/goals");
    await alpha.page.getByRole("button", { name: "New goal" }).click();
    const goalDialog = alpha.page.getByRole("dialog");
    await goalDialog.getByLabel("Title").fill(alphaGoal);
    await goalDialog.getByLabel("Level").selectOption("year");
    await goalDialog.getByRole("button", { name: "Add goal" }).click();
    await expect(goalDialog).toBeHidden();

    const betaTask = uniqueName("Beta Delete Task");
    await beta.page.goto("/tasks?view=today");
    await beta.page.getByLabel("Quick add task").fill(betaTask);
    await beta.page.getByLabel("Quick add task").press("Enter");
    await expect(beta.page.getByText(betaTask, { exact: true })).toBeVisible();
    await expect(beta.page.getByLabel("Quick add task")).toBeEnabled();
    expect(fs.existsSync(userDbPath(betaOldId))).toBe(true);
    expect(systemUserExists(betaOldId)).toBe(true);

    // Account page shows the profile, export links and delete sheet.
    await beta.page.goto("/settings/account");
    await expect(beta.page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    await expect(beta.page.locator("body")).toContainText(beta.email);
    await expect(
      beta.page.getByRole("link", { name: /Download my data \(JSON\)/ }),
    ).toHaveAttribute("href", "/api/export/json");
    await beta.page.getByRole("button", { name: "Delete my account" }).click();
    const dialog = beta.page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const confirm = dialog.getByRole("button", { name: "Schedule deletion" });
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Email").fill(beta.email);
    await expect(confirm).toBeDisabled();
    await dialog.getByLabel("Type DELETE").fill("DELETE");
    await expect(confirm).toBeEnabled();
    await confirm.click();

    await expect(beta.page).toHaveURL(/\/login\?deletion=scheduled$/);
    await expect(beta.page.getByTestId("login-deletion-scheduled")).toBeVisible();
    expect(fs.existsSync(userDbPath(betaOldId))).toBe(true);
    expect(systemUserExists(betaOldId)).toBe(true);
    expect(accountDeletedMailCount(betaOldId)).toBe(0);

    // The owner runs account-purge once the cooling-off has elapsed.
    setDeletionScheduledAt(betaOldId, Date.now() - 60_000);
    await ownerPage.context().clearCookies({ name: "lifevels_admin_reauth" });
    await ownerPage.goto("/admin/system");
    await waitForHydrated(ownerPage);
    await ownerPage.getByTestId("system-job-run-account-purge").click();
    const reauthSheet = ownerPage.getByRole("dialog");
    await expect(reauthSheet).toBeVisible();
    await reauthSheet.getByLabel("Password", { exact: true }).fill(E2E_PASSWORD);
    await reauthSheet.getByRole("button", { name: "Confirm", exact: true }).click();
    await expect(reauthSheet).toBeHidden();
    await ownerPage.getByTestId("system-job-run-account-purge").click();
    await expect.poll(() => systemUserExists(betaOldId)).toBe(false);
    expect(fs.existsSync(userDbPath(betaOldId))).toBe(false);
    expect(accountDeletedMailCount(betaOldId)).toBe(1);

    // B's session is gone.
    await beta.page.goto("/dashboard");
    await expect(beta.page).toHaveURL(/\/login\?next=/);

    // A's data is untouched.
    expect(fs.existsSync(userDbPath(alpha.id))).toBe(true);
    expect(systemUserExists(alpha.id)).toBe(true);
    await alpha.page.goto("/tasks?view=today");
    await expect(alpha.page.locator("body")).toContainText(alphaTask);
    await alpha.page.goto("/goals");
    await expect(alpha.page.locator("body")).toContainText(alphaGoal);
    const alphaExport = await alpha.context.request.get("/api/export/json");
    expect(alphaExport.status()).toBe(200);
    const alphaData = (await alphaExport.json()) as { app?: string };
    expect(alphaData.app).toBe("Lifevels");
    const alphaRaw = JSON.stringify(alphaData);
    expect(alphaRaw).toContain(alphaTask);
    expect(alphaRaw).not.toContain(betaTask);

    // B can sign up again and starts with a fresh, empty database.
    const again = await beta.context.request.post("/api/auth/test-login", {
      data: { email: betaEmail, secret: TEST_LOGIN_SECRET },
    });
    expect(again.status()).toBe(200);
    const againBody = (await again.json()) as { user: { id: string; email: string } };
    expect(againBody.user.id).not.toBe(betaOldId);
    expect(againBody.user.email).toBe(betaEmail);
    trackedUserIds.add(againBody.user.id);
    await skipOnboardingFor(beta.context, againBody.user.id);
    expect(fs.existsSync(userDbPath(betaOldId))).toBe(false);

    await beta.page.goto("/tasks?view=today");
    await expect(beta.page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
    await expect(beta.page.locator("body")).not.toContainText(betaTask);
    const freshExport = await beta.context.request.get("/api/export/json");
    expect(freshExport.status()).toBe(200);
    const freshData = (await freshExport.json()) as {
      app?: string;
      tables?: { goals?: unknown[]; tasks?: unknown[] };
    };
    expect(freshData.app).toBe("Lifevels");
    expect(JSON.stringify(freshData)).not.toContain(betaTask);
    expect(JSON.stringify(freshData)).not.toContain(alphaTask);
  } finally {
    await alpha.context.close();
    await beta.context.close();
  }
});

test("a session for a deleted or disabled account redirects to sign in instead of crashing", async ({
  browser,
  baseURL,
}) => {
  const user = await signInUser(browser, baseURL!, uniqueEmail("expired"), {
    skipOnboarding: false,
  });
  try {
    // Remove the system row before the server caches this user, while the
    // browser still holds a valid session cookie.
    const sqlite = new Database(SYSTEM_DB_PATH);
    try {
      sqlite.prepare("delete from users where id = ?").run(user.id);
    } finally {
      sqlite.close();
    }

    const api = await user.context.request.get("/api/export/json", { maxRedirects: 0 });
    expect(api.status()).toBe(401);

    await user.page.goto("/dashboard");
    await expect(user.page).toHaveURL(/\/login\?error=session_expired$/);
    await expect(user.page.getByText("Your session ended. Sign in again.")).toBeVisible();

    // The stale cookie is cleared, so later visits redirect to login cleanly.
    await user.page.goto("/dashboard");
    await expect(user.page).toHaveURL(/\/login\?next=/);
  } finally {
    await user.context.close();
  }
});

test("the owner cannot delete themselves while other users exist", async ({
  page,
  browser,
  baseURL,
}) => {
  const other = await signInUser(browser, baseURL!, uniqueEmail("owner-check"));
  try {
    await page.goto("/settings/account");
    await expect(page.getByRole("heading", { name: "Account", level: 1 })).toBeVisible();
    await expect(page.locator("body")).toContainText(/You.re the owner/i);
    await expect(page.getByRole("button", { name: "Delete my account" })).toBeDisabled();
    expect(other.id).toBeTruthy();
  } finally {
    await other.context.close();
  }
});
