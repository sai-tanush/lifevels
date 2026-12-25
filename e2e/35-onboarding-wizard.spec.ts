import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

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

type FreshUser = {
  id: string;
  email: string;
  context: BrowserContext;
  page: Page;
};

const trackedUserIds = new Set<string>();

function uniqueEmail(prefix: string): string {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  return `wizard-${prefix}-${stamp}@example.com`;
}

function userDbPath(userId: string): string {
  return path.join(USERS_DIR, `${userId}.db`);
}

function readSetting(userId: string, key: string): string | null {
  const dbPath = userDbPath(userId);
  if (!fs.existsSync(dbPath)) return null;
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const row = sqlite.prepare("select value from settings where key = ?").get(key) as
      { value: string } | undefined;
    return row?.value ?? null;
  } finally {
    sqlite.close();
  }
}

async function signInFresh(
  browser: Browser,
  baseURL: string,
  options: { email: string; viewport: { width: number; height: number }; name?: string },
): Promise<FreshUser> {
  const context = await browser.newContext({
    baseURL,
    viewport: options.viewport,
    storageState: { cookies: [], origins: [] },
  });
  const response = await context.request.post("/api/auth/test-login", {
    data: {
      email: options.email,
      secret: TEST_LOGIN_SECRET,
      name: options.name ?? "Test Person",
    },
  });
  expect(response.status(), `test-login for ${options.email}`).toBe(200);
  const body = (await response.json()) as { user: { id: string; email: string } };
  trackedUserIds.add(body.user.id);
  const page = await context.newPage();
  return { id: body.user.id, email: body.user.email, context, page };
}

async function expectStep(page: Page, step: number): Promise<void> {
  await expect(page.getByText(`Step ${step} of 7`)).toBeVisible();
}

async function clickNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Next", exact: true }).click();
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

test("existing seeded e2e users are not redirected to the wizard", async ({ page }) => {
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
});

test("a fresh user completes the wizard on desktop and lands on a populated dashboard", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const user = await signInFresh(browser, baseURL!, {
    email: uniqueEmail("desktop"),
    viewport: { width: 1280, height: 900 },
    name: "Mira Sample",
  });
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    await expectStep(page, 1);
    await expect(page.getByRole("heading", { name: "Welcome, Mira" })).toBeVisible();
    await expect(page.getByText("₹ INR")).toBeVisible();
    await expect(page.getByLabel("Timezone")).toBeVisible();
    await clickNext(page);
    await expectStep(page, 2);

    // Life areas: add a custom area and keep the defaults.
    await page.getByLabel("Add your own").fill("Creativity");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("button", { name: "Creativity", exact: true })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await clickNext(page);
    await expectStep(page, 3);

    // Your 2027: theme plus two templates.
    const theme = "Make steady progress, quietly.";
    await page.getByLabel("Theme for the year").fill(theme);
    await page.getByRole("button", { name: "Train 150 times" }).click();
    await page.getByRole("button", { name: "Save ₹5,00,000" }).click();
    await clickNext(page);
    await expectStep(page, 4);

    // What to track: one extra habit and screen-time limits.
    await page.getByRole("button", { name: /Water/ }).click();
    await page.getByRole("switch", { name: "Screen time limits" }).click();
    await expect(page.getByRole("switch", { name: "Screen time limits" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await clickNext(page);
    await expectStep(page, 5);

    // Money: an account with a pocket and editable budgets from income.
    await page.getByRole("button", { name: "Add account" }).click();
    await page.getByLabel("Account name").fill("Invented Savings");
    await page.getByLabel("Opening balance (₹)").fill("50000");
    await page.getByLabel("Last 4 digits (optional)").fill("4321");
    await page.getByLabel(/Money held for someone else\?/).check();
    await page.getByLabel("What is it for?").fill("Friends trip fund");
    await page.getByLabel("Amount held (₹)").fill("5000");
    await page.getByLabel("Monthly income (₹, optional)").fill("80000");
    await page.getByLabel("Monthly income (₹, optional)").blur();
    await expect(page.getByLabel("Rent budget (₹)")).toBeVisible();
    await page.getByLabel("Rent budget (₹)").fill("21000");
    await clickNext(page);
    await expectStep(page, 6);

    // Hunter System.
    const hunterSwitch = page.getByRole("switch", { name: "Turn on Hunter System" });
    await expect(hunterSwitch).toHaveAttribute("aria-checked", "true");
    await page.getByLabel("Player name").fill("MiraPlayer");
    await clickNext(page);
    await expectStep(page, 7);

    await expect(page.getByText(theme)).toBeVisible();
    await expect(page.getByText(/Train 150 times/)).toBeVisible();
    await expect(page.getByText(/Invented Savings/)).toBeVisible();
    await expect(page.getByText(/On · MiraPlayer/)).toBeVisible();
    await page.getByRole("button", { name: "Open dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.locator("body")).toContainText("Train 150 times");
    await expect(page.getByRole("heading", { name: "Gym" })).toBeVisible();
    await expect(page.locator(".driver-popover")).toHaveCount(0);
    expect(readSetting(user.id, "onboarding.status")).toBe("completed");
  } finally {
    await user.context.close();
  }
});

test("the wizard works at 390px, resumes where left off, and the tour button is wired", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const user = await signInFresh(browser, baseURL!, {
    email: uniqueEmail("mobile"),
    viewport: { width: 390, height: 844 },
    name: "Dev Sample",
  });
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    await expectStep(page, 1);
    await clickNext(page);
    await expectStep(page, 2);

    // Reloading resumes at step 2.
    await page.reload();
    await expectStep(page, 2);

    await clickNext(page);
    await expectStep(page, 3);
    await page.getByLabel("Theme for the year").fill("Read more, scroll less.");
    await page.getByRole("button", { name: "Read 18 books" }).click();
    await clickNext(page);
    await expectStep(page, 4);
    await page.getByRole("button", { name: /Journaling/ }).click();
    await clickNext(page);
    await expectStep(page, 5);
    await clickNext(page);
    await expectStep(page, 6);
    await page.getByRole("switch", { name: "Turn on Hunter System" }).click();
    await clickNext(page);
    await expectStep(page, 7);
    await page.getByRole("button", { name: "Take a quick tour" }).click();
    await expect(page).toHaveURL(/\/dashboard\?tour=dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.locator("body")).toContainText("Read 18 books");
    await expect(page.getByRole("heading", { name: "Gym" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Gym", exact: true })).toHaveCount(0);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow).toBeLessThanOrEqual(1);

    // Settings → Preferences can turn the Hunter System back on.
    await page.goto("/settings/preferences");
    await expect(page.getByRole("heading", { name: "Preferences", level: 1 })).toBeVisible();
    const preferenceToggle = page.getByRole("switch", { name: "Hunter System" });
    await expect(preferenceToggle).toHaveAttribute("aria-checked", "false");
    await preferenceToggle.click();
    await expect(preferenceToggle).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByText("Preferences saved.")).toBeVisible();
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Gym" })).toBeVisible();
  } finally {
    await user.context.close();
  }
});

test("skip setup ends the wizard and the dashboard checklist remains", async ({
  browser,
  baseURL,
}) => {
  const user = await signInFresh(browser, baseURL!, {
    email: uniqueEmail("skip"),
    viewport: { width: 1280, height: 900 },
    name: "Skip Sample",
  });
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    await page.getByRole("button", { name: "Skip setup" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Getting started" })).toBeVisible();
    expect(readSetting(user.id, "onboarding.status")).toBe("skipped");
    await page.goto("/goals");
    await expect(page).toHaveURL(/\/goals$/);
  } finally {
    await user.context.close();
  }
});

test("sample data loads from step 1 and Start fresh resets the planner", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const user = await signInFresh(browser, baseURL!, {
    email: uniqueEmail("sample"),
    viewport: { width: 1280, height: 900 },
    name: "Sample Person",
  });
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    await page.getByRole("button", { name: "Explore with sample data first" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByText("You're viewing sample data.")).toBeVisible();
    expect(readSetting(user.id, "onboarding.sample_data")).toBe("1");

    await page.getByRole("button", { name: "Start fresh" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(
      "This removes everything in your planner, including anything you added since",
    );
    await expect(dialog).toContainText(
      "connected integrations (Calendar, Strava, Gmail) and reminders",
    );
    const confirmButton = dialog.getByRole("button", { name: "Remove everything" });
    await expect(confirmButton).toBeDisabled();
    const confirmLabel = dialog.getByLabel("Type RESET to confirm");
    await confirmLabel.fill("reset");
    await expect(confirmButton).toBeDisabled();
    await confirmLabel.fill("RESET");
    await expect(confirmButton).toBeEnabled();
    await confirmButton.click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText("You're viewing sample data.")).toHaveCount(0);
    expect(readSetting(user.id, "onboarding.sample_data")).toBeNull();
  } finally {
    await user.context.close();
  }
});
