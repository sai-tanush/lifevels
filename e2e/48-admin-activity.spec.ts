import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";
import { openQuickAddForm, transactionRow, uniqueName, waitForHydrated } from "./helpers";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const SYSTEM_DB_PATH = path.resolve(process.cwd(), "data/e2e.system.db");
const USERS_DIR = path.resolve(process.cwd(), "data/e2e-users");

type MemberSession = { id: string; email: string; context: BrowserContext; page: Page };
const trackedUserIds = new Set<string>();

function uniqueMemberEmail(): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `member-activity-${stamp}@example.com`;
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

async function signInMember(browser: Browser, baseURL: string): Promise<MemberSession> {
  const context = await browser.newContext({
    baseURL,
    viewport: { width: 1280, height: 900 },
    storageState: { cookies: [], origins: [] },
  });
  const email = uniqueMemberEmail();
  const response = await context.request.post("/api/auth/test-login", {
    data: { email, secret: TEST_LOGIN_SECRET },
  });
  expect(response.status(), `test-login for ${email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string; email: string } };
  trackedUserIds.add(body.user.id);
  await skipOnboardingFor(context, body.user.id);
  const page = await context.newPage();
  return { id: body.user.id, email: body.user.email, context, page };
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
      fs.rmSync(path.join(USERS_DIR, `${id}.db${suffix}`), { force: true });
    }
  }
});

test("member actions appear in the admin live feed without any text content", async ({
  browser,
  baseURL,
  page,
}) => {
  test.setTimeout(180_000);
  const member = await signInMember(browser, baseURL!);
  const taskTitle = uniqueName("Private task title");
  const expenseNote = uniqueName("Private lunch note");
  const amount = "4321";

  try {
    await member.page.goto("/tasks?view=today");
    await waitForHydrated(member.page);
    await expect(member.page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
    await member.page.getByLabel("Quick add task").fill(taskTitle);
    const taskResponse = member.page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await member.page.getByLabel("Quick add task").press("Enter");
    await taskResponse;
    await expect(member.page.getByText(taskTitle, { exact: true })).toBeVisible();

    await member.page.goto("/finance/transactions");
    await waitForHydrated(member.page);
    await expect(
      member.page.getByRole("heading", { name: "Transactions", level: 1 }),
    ).toBeVisible();
    const form = await openQuickAddForm(member.page);
    await form.getByLabel("Amount (₹)").fill(amount);
    const food = form.getByRole("group", { name: "Category" }).getByRole("button", {
      name: "Food",
      exact: true,
    });
    if (await food.count()) await food.click();
    await form.getByLabel("Note").fill(expenseNote);
    const responsePromise = member.page.waitForResponse(
      (response) => response.request().method() === "POST",
    );
    await form.getByRole("button", { name: "Add expense" }).click();
    await responsePromise;
    await expect(transactionRow(member.page, expenseNote)).toBeVisible();

    await page.goto("/admin/activity");
    await waitForHydrated(page);
    await expect(page.getByRole("heading", { name: "Activity", level: 1 })).toBeVisible();

    const pause = page.getByTestId("activity-pause");
    await expect(pause).toHaveAttribute("aria-pressed", "false");
    await pause.click();
    await expect(pause).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByText("Paused — feed will not refresh.")).toBeVisible();

    await page.getByTestId("activity-filter-user").selectOption(member.id);
    const feed = page.getByTestId("activity-feed");
    const rows = feed.getByTestId("activity-feed-row");
    await expect(rows.filter({ hasText: "created a task" }).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(rows.filter({ hasText: "logged an expense" }).first()).toBeVisible();
    await expect(rows.filter({ hasText: "opened Money" }).first()).toBeVisible();

    const maskedEmail = `m***@${member.email.split("@")[1]}`;
    const feedText = await feed.innerText();
    expect(feedText).toContain(maskedEmail);
    expect(feedText).toContain("member");
    expect(feedText).not.toContain(member.email);
    expect(feedText).not.toContain(taskTitle);
    expect(feedText).not.toContain(expenseNote);
    expect(feedText).not.toContain(amount);

    await page.getByTestId("activity-filter-action").selectOption("task.created");
    await expect(rows.filter({ hasText: "created a task" }).first()).toBeVisible();
    await expect(rows.filter({ hasText: "logged an expense" })).toHaveCount(0);
  } finally {
    await member.context.close();
  }
});
