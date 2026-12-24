import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, test, type Browser, type BrowserContext, type Page } from "@playwright/test";

const TEST_LOGIN_SECRET =
  process.env.E2E_TEST_LOGIN_SECRET ?? "e2e-test-login-secret-please-change-0123456789";
const CHANGELOG_VERSION = "2026.12";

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
  return `review-${prefix}-${stamp}@example.com`;
}

function userDbPath(userId: string): string {
  return path.join(USERS_DIR, `${userId}.db`);
}

function readUserSetting(userId: string, key: string): string | null {
  const dbPath = userDbPath(userId);
  if (!fs.existsSync(dbPath)) return null;
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    const row = sqlite.prepare("select value from settings where key = ?").get(key) as
      | { value: string }
      | undefined;
    return row?.value ?? null;
  } finally {
    sqlite.close();
  }
}

function readUserRows(userId: string, sql: string): string[] {
  const dbPath = userDbPath(userId);
  if (!fs.existsSync(dbPath)) return [];
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return (sqlite.prepare(sql).all() as Array<{ name: string }>).map((row) => row.name);
  } finally {
    sqlite.close();
  }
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
    timezoneId: "Asia/Kolkata",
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

async function clickNext(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Next", exact: true }).click();
}

async function expectStep(page: Page, step: number): Promise<void> {
  await expect(page.getByText(`Step ${step} of 7`)).toBeVisible();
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

test("step 2 validates long names, blocks duplicates and lets custom chips be removed", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const user = await signInFresh(
    browser,
    baseURL!,
    uniqueEmail("areas"),
    "Area Tester",
  );
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    await clickNext(page);
    await expectStep(page, 2);

    // Long custom names are capped by the input and rejected without creating a chip.
    const input = page.getByLabel("Add your own");
    await expect(input).toHaveAttribute("maxlength", "60");
    const longName = "A".repeat(61);
    await input.evaluate((element, value) => {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
      setter?.call(element, value);
      element.dispatchEvent(new Event("input", { bubbles: true }));
    }, longName);
    await expect(page.getByText("Keep it under 60 characters.")).toBeVisible();
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.locator('button[aria-pressed]', { hasText: longName })).toHaveCount(0);

    // Whitespace is collapsed and surrounding spaces are trimmed.
    await page.getByLabel("Add your own").fill("  Creative   Writing  ");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const creative = page.getByRole("button", { name: "Creative Writing", exact: true });
    await expect(creative).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByRole("button", { name: "Remove Creative Writing" })).toBeVisible();

    // Built-in duplicates are compared case-insensitively, select the existing chip
    // and clear the message once it is toggled off.
    const health = page.getByRole("button", { name: "Health", exact: true });
    await health.click();
    await expect(health).toHaveAttribute("aria-pressed", "false");
    await page.getByLabel("Add your own").fill("  HEALTH ");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("That area is already in the list.")).toBeVisible();
    await expect(health).toHaveAttribute("aria-pressed", "true");
    await health.click();
    await expect(health).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("That area is already in the list.")).toHaveCount(0);
    await health.click();
    await expect(health).toHaveAttribute("aria-pressed", "true");

    // Custom duplicate names are also rejected and select the existing chip.
    await creative.click();
    await expect(creative).toHaveAttribute("aria-pressed", "false");
    await page.getByLabel("Add your own").fill("creative writing");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("That area is already in the list.")).toBeVisible();
    await expect(creative).toHaveAttribute("aria-pressed", "true");
    await creative.click();
    await expect(creative).toHaveAttribute("aria-pressed", "false");
    await expect(page.getByText("That area is already in the list.")).toHaveCount(0);

    // The remove button deletes a custom chip from the row.
    await page.getByLabel("Add your own").fill("Garden");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByRole("button", { name: "Garden", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Remove Garden" }).click();
    await expect(page.getByRole("button", { name: "Garden", exact: true })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Remove Garden" })).toHaveCount(0);
    await page.getByRole("button", { name: "Remove Creative Writing" }).click();

    // Custom areas are capped at 12 with a visible explanation.
    for (let index = 1; index <= 12; index += 1) {
      await page.getByLabel("Add your own").fill(`Custom ${index}`);
      await page.getByRole("button", { name: "Add", exact: true }).click();
      await expect(page.getByRole("button", { name: `Custom ${index}`, exact: true })).toBeVisible();
    }
    await page.getByLabel("Add your own").fill("Custom 13");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await expect(page.getByText("You can add up to 12 custom areas.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Custom 13", exact: true })).toHaveCount(0);
    for (let index = 1; index <= 12; index += 1) {
      await page.getByRole("button", { name: `Remove Custom ${index}`, exact: true }).click();
    }

    // Next succeeds with the deselected custom chip dropped from the submitted list.
    await clickNext(page);
    await expectStep(page, 3);
    const areas = readUserRows(user.id, "select name from areas");
    expect(areas).not.toContain("Creative Writing");
    expect(areas).not.toContain("Garden");
    expect(areas).toEqual(
      expect.arrayContaining(["Health", "Career", "Finance", "Learning", "Hobbies", "Relationships"]),
    );
  } finally {
    await user.context.close();
  }
});

test("no habit is preselected, the summary stays empty and Preferences lists grouped timezones", async ({
  browser,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const user = await signInFresh(
    browser,
    baseURL!,
    uniqueEmail("defaults"),
    "Default Tester",
  );
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole("dialog", { name: /What's new/ })).toHaveCount(0);
    await clickNext(page);
    await expectStep(page, 2);
    await clickNext(page);
    await expectStep(page, 3);
    await clickNext(page);
    await expectStep(page, 4);

    const trackerGroup = page.getByRole("group", { name: "Trackers" });
    await expect(trackerGroup.getByRole("button")).toHaveCount(6);
    await expect(trackerGroup.getByRole("button", { pressed: true })).toHaveCount(0);
    await expect(trackerGroup.getByRole("button", { name: /Badminton/ })).toHaveAttribute(
      "aria-pressed",
      "false",
    );

    await clickNext(page);
    await expectStep(page, 5);
    await clickNext(page);
    await expectStep(page, 6);
    await clickNext(page);
    await expectStep(page, 7);
    await expect(page.getByText("Badminton")).toHaveCount(0);

    await page.getByRole("button", { name: "Open dashboard" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog", { name: /What's new/ })).toHaveCount(0);
    expect(readUserSetting(user.id, "onboarding.status")).toBe("completed");
    expect(readUserSetting(user.id, "whatsnew.seen_version")).toBe(CHANGELOG_VERSION);
    expect(readUserRows(user.id, "select name from trackers")).toEqual([]);

    // A fresh account with zero trackers renders empty states, not errors or NaN.
    await expect(page.getByText("No daily habits yet.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Create a tracker" })).toBeVisible();
    await page.goto("/daily");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByText("No daily habits yet.")).toBeVisible();
    await expect(page.locator("main")).not.toContainText("NaN");
    await page.goto("/hobbies");
    await expect(page.getByText(/No active trackers yet/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Add a tracker" })).toBeVisible();
    await expect(page.locator("main")).not.toContainText("NaN");
    await page.goto("/analytics?tab=habits");
    await expect(page.getByText(/No activity logged in/)).toBeVisible();
    await expect(page.locator("main")).not.toContainText("NaN");
    await page.goto("/reviews");
    await expect(page.getByRole("heading", { name: "Reviews", level: 1 })).toBeVisible();
    await expect(page.locator("main")).not.toContainText("NaN");

    // Settings → Preferences uses the same grouped timezone list.
    await page.goto("/settings/preferences");
    await expect(page.getByRole("heading", { name: "Preferences", level: 1 })).toBeVisible();
    const timezone = page.getByLabel("Timezone");
    await expect(timezone).toHaveValue("Asia/Kolkata");
    const values = await timezone
      .locator("option")
      .evaluateAll((options) => options.map((option) => (option as HTMLOptionElement).value));
    expect(values.length).toBeGreaterThanOrEqual(40);
    expect(values[0]).toBe("Asia/Kolkata");
    expect(values).toEqual(
      expect.arrayContaining([
        "Asia/Tokyo",
        "Asia/Kathmandu",
        "Europe/Berlin",
        "Africa/Nairobi",
        "America/Toronto",
        "America/Sao_Paulo",
        "Australia/Brisbane",
      ]),
    );
    expect(await timezone.locator("optgroup").count()).toBeGreaterThanOrEqual(5);
    await timezone.selectOption("Europe/Berlin");
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByText("Preferences saved.")).toBeVisible();
    await expect(timezone).toHaveValue("Europe/Berlin");
  } finally {
    await user.context.close();
  }
});

test("skipping setup never shows What's new and records the current version as seen", async ({
  browser,
  baseURL,
}) => {
  const user = await signInFresh(
    browser,
    baseURL!,
    uniqueEmail("skip"),
    "Skip Reviewer",
  );
  try {
    const { page } = user;
    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/welcome$/);
    await expect(page.getByRole("dialog", { name: /What's new/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Skip setup" }).click();
    await expect(page).toHaveURL(/\/dashboard$/);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog", { name: /What's new/ })).toHaveCount(0);
    expect(readUserSetting(user.id, "onboarding.status")).toBe("skipped");
    expect(readUserSetting(user.id, "whatsnew.seen_version")).toBe(CHANGELOG_VERSION);
  } finally {
    await user.context.close();
  }
});
