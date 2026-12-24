import { test, expect, type Page } from "@playwright/test";
import { isMobilePage, todayISO, uniqueName, withE2eDb } from "./helpers";

const CHANGELOG_VERSION = "2026.12";
const TOUR_IDS = ["dashboard", "daily", "goals", "finance", "gym"] as const;
const TOUR_KEYS = [...TOUR_IDS.map((id) => `tour.${id}.seen`), "tour.auto.day"];

type SavedSetting = { key: string; value: string; updatedAt: number };

function readSetting(key: string): SavedSetting | null {
  return withE2eDb((sqlite) => {
    const row = sqlite
      .prepare("select key, value, updated_at as updatedAt from settings where key = ?")
      .get(key) as SavedSetting | undefined;
    return row ?? null;
  });
}

function writeSetting(key: string, value: string): void {
  withE2eDb((sqlite) => {
    sqlite
      .prepare(
        "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
      )
      .run(key, value, Date.now());
  });
}

function deleteSetting(key: string): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from settings where key = ?").run(key);
  });
}

function restoreSettings(saved: Map<string, SavedSetting | null>): void {
  for (const [key, row] of saved) {
    if (row) {
      withE2eDb((sqlite) => {
        sqlite
          .prepare(
            "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at",
          )
          .run(row.key, row.value, row.updatedAt);
      });
    } else {
      deleteSetting(key);
    }
  }
}

function snapshotSettings(keys: string[]): Map<string, SavedSetting | null> {
  return new Map(keys.map((key) => [key, readSetting(key)]));
}

function prepareTours(seen: boolean): void {
  writeSetting("onboarding.status", "completed");
  writeSetting("whatsnew.seen_version", CHANGELOG_VERSION);
  deleteSetting("tour.auto.day");
  for (const id of TOUR_IDS) {
    if (seen) writeSetting(`tour.${id}.seen`, "1");
    else deleteSetting(`tour.${id}.seen`);
  }
}

async function waitForSetting(key: string, value: string): Promise<void> {
  await expect
    .poll(() =>
      withE2eDb((sqlite) => {
        const row = sqlite.prepare("select value from settings where key = ?").get(key) as
          { value: string } | undefined;
        return row?.value ?? null;
      }),
    )
    .toBe(value);
}

async function clearChecklistStorage(page: Page): Promise<void> {
  await page.goto("/settings/preferences");
  await page.evaluate(() => {
    window.localStorage.removeItem("planner:onboarding-dismissed");
    window.localStorage.removeItem("planner:onboarding-complete-toasted");
  });
}

test("dashboard tour shows once, closes with Esc and can be replayed", async ({ page }) => {
  const keys = ["onboarding.status", "whatsnew.seen_version", ...TOUR_KEYS];
  const saved = snapshotSettings(keys);
  prepareTours(false);

  try {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

    const popover = page.locator(".driver-popover");
    await expect(popover).toBeVisible();
    await expect(popover.getByText("This is today's plan")).toBeVisible();
    await expect(popover.getByRole("button", { name: "Back" })).toBeHidden();

    await popover.getByRole("button", { name: "Next" }).click();
    await expect(popover.getByText("Log a win in one tap")).toBeVisible();
    await expect(popover.getByRole("button", { name: "Back" })).toBeVisible();

    await popover.getByRole("button", { name: "Next" }).click();
    await expect(popover.getByText("Your year at a glance")).toBeVisible();
    await popover.getByRole("button", { name: "Next" }).click();
    await expect(popover.getByText("Goals stay in view")).toBeVisible();
    await expect(popover.getByRole("button", { name: "Done" })).toBeVisible();
    await expect(popover.getByRole("button", { name: "Next" })).toHaveCount(0);

    await popover.getByRole("button", { name: "Done" }).click();
    await expect(popover).toBeHidden();
    await expect(page.locator(".driver-overlay")).toHaveCount(0);
    expect(await page.evaluate(() => document.body.classList.contains("driver-active"))).toBe(false);
    await waitForSetting("tour.dashboard.seen", "1");

    // Seen tours do not auto-start on the next visit.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.locator(".driver-popover")).toHaveCount(0);

    // Settings -> Preferences has a Product tours section with Replay.
    await page.goto("/settings/preferences");
    await expect(page.getByRole("heading", { name: "Preferences", level: 1 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Product tours" })).toBeVisible();
    await page.getByRole("button", { name: "Replay Dashboard tour" }).click();
    const replay = page.locator(".driver-popover");
    await expect(replay).toBeVisible();
    await expect(replay.getByText("This is today's plan")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(replay).toBeHidden();
    await expect(page.locator(".driver-overlay")).toHaveCount(0);
    expect(await page.evaluate(() => document.body.classList.contains("driver-active"))).toBe(false);
    expect(
      await page.evaluate(() => Boolean(document.activeElement?.closest(".driver-popover"))),
    ).toBe(false);
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
  } finally {
    restoreSettings(saved);
  }
});

test("at most one tour auto-starts per day and the rest stay replayable", async ({ page }) => {
  const keys = ["onboarding.status", "whatsnew.seen_version", ...TOUR_KEYS];
  const saved = snapshotSettings(keys);
  prepareTours(false);

  try {
    await page.goto("/dashboard");
    const popover = page.locator(".driver-popover");
    await expect(popover).toBeVisible();
    await expect(popover.getByText("This is today's plan")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(popover).toBeHidden();
    await expect(page.locator(".driver-overlay")).toHaveCount(0);
    expect(await page.evaluate(() => document.body.classList.contains("driver-active"))).toBe(false);
    await waitForSetting("tour.auto.day", todayISO());

    await page.goto("/daily");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.locator(".driver-popover")).toHaveCount(0);

    await page.goto("/goals");
    await expect(page.getByRole("heading", { name: "Goals", level: 1 })).toBeVisible();
    await expect(page.locator(".driver-popover")).toHaveCount(0);

    // Unseen tours remain available manually from Settings -> Preferences.
    await page.goto("/settings/preferences");
    for (const label of ["Dashboard", "Today", "Goals", "Finance", "Gym"]) {
      await expect(page.getByRole("button", { name: `Replay ${label} tour` })).toBeVisible();
    }
    await page.getByRole("button", { name: "Replay Today tour" }).click();
    await expect(page.locator(".driver-popover")).toBeVisible();
    await expect(page.locator(".driver-popover").getByText("Pick three things")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".driver-popover")).toBeHidden();
  } finally {
    restoreSettings(saved);
  }
});

test("command palette starts the tour for the current page", async ({ page }) => {
  test.skip(isMobilePage(page), "Desktop-only: physical keyboard shortcuts");
  const keys = ["onboarding.status", "whatsnew.seen_version", ...TOUR_KEYS];
  const saved = snapshotSettings(keys);
  prepareTours(true);

  try {
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.locator(".driver-popover")).toHaveCount(0);

    await page.keyboard.press("Control+k");
    const palette = page.getByRole("dialog", { name: "Command menu" });
    await expect(palette).toBeVisible();
    await palette.getByPlaceholder("Search pages or run a command…").fill("Take a tour");
    await palette.getByRole("option", { name: /Take a tour of this page/ }).click();
    await expect(page.locator(".driver-popover")).toBeVisible();
    await expect(page.locator(".driver-popover").getByText("This is today's plan")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(".driver-popover")).toBeHidden();
  } finally {
    restoreSettings(saved);
  }
});

test("what's new dialog shows once and remembers dismissal", async ({ page }) => {
  const keys = ["onboarding.status", "whatsnew.seen_version", ...TOUR_KEYS];
  const saved = snapshotSettings(keys);
  prepareTours(true);
  deleteSetting("whatsnew.seen_version");

  try {
    await page.goto("/dashboard");
    const dialog = page.getByRole("dialog", { name: "What's new in Lifevels" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/Accounts and investments/)).toBeVisible();
    await expect(dialog.getByText(/Multi-user sign-in/)).toBeVisible();

    await dialog.getByRole("button", { name: "Got it" }).click();
    await expect(dialog).toBeHidden();
    await waitForSetting("whatsnew.seen_version", CHANGELOG_VERSION);

    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByRole("dialog", { name: "What's new in Lifevels" })).toHaveCount(0);
  } finally {
    restoreSettings(saved);
  }
});

const INSERTED_IDS = {
  vision: "e2e36-vision",
  goal: "e2e36-goal",
  tracker: "e2e36-tracker",
  category: "e2e36-category",
  budget: "e2e36-budget",
  account: "e2e36-account",
  transaction: "e2e36-transaction",
  workout: "e2e36-workout",
  task: "e2e36-task",
};

function cleanupChecklistData(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from goals where id = ?").run(INSERTED_IDS.goal);
    sqlite.prepare("delete from trackers where id = ?").run(INSERTED_IDS.tracker);
    sqlite.prepare("delete from budgets where id = ?").run(INSERTED_IDS.budget);
    sqlite.prepare("delete from fin_categories where id = ?").run(INSERTED_IDS.category);
    sqlite.prepare("delete from transactions where id = ?").run(INSERTED_IDS.transaction);
    sqlite.prepare("delete from fin_accounts where id = ?").run(INSERTED_IDS.account);
    sqlite.prepare("delete from workouts where id = ?").run(INSERTED_IDS.workout);
    sqlite.prepare("delete from tasks where id = ?").run(INSERTED_IDS.task);
    sqlite.prepare("delete from vision where id = ?").run(INSERTED_IDS.vision);
    sqlite.prepare("delete from xp_events where module = 'onboarding'").run();
  });
}

function insertCompletedChecklist(): void {
  const today = todayISO();
  const year = Math.max(2027, Number(today.slice(0, 4)));
  const month = today.slice(0, 7);
  withE2eDb((sqlite) => {
    cleanupChecklistData();
    sqlite
      .prepare("insert into vision (id, year, area_id, theme) values (?, ?, null, ?)")
      .run(INSERTED_IDS.vision, year, "E2E calm year");
    sqlite
      .prepare(
        "insert into goals (id, title, level, period_start, period_end, status) values (?, ?, 'year', ?, ?, 'active')",
      )
      .run(INSERTED_IDS.goal, uniqueName("E2E goal"), `${year}-01-01`, `${year}-12-31`);
    sqlite
      .prepare("insert into trackers (id, name, kind) values (?, ?, 'count')")
      .run(INSERTED_IDS.tracker, uniqueName("E2E tracker"));
    sqlite
      .prepare("insert into fin_categories (id, name, type) values (?, ?, 'expense')")
      .run(INSERTED_IDS.category, uniqueName("E2E cat"));
    sqlite
      .prepare("insert into budgets (id, category_id, month, limit_paise) values (?, ?, ?, ?)")
      .run(INSERTED_IDS.budget, INSERTED_IDS.category, month, 250000);
    sqlite
      .prepare("insert into fin_accounts (id, name, opening_date) values (?, ?, ?)")
      .run(INSERTED_IDS.account, uniqueName("E2E account"), `${year}-01-01`);
    sqlite
      .prepare(
        "insert into transactions (id, date, amount_paise, type) values (?, ?, ?, 'expense')",
      )
      .run(INSERTED_IDS.transaction, today, 9999);
    sqlite
      .prepare("insert into workouts (id, date) values (?, ?)")
      .run(INSERTED_IDS.workout, today);
    sqlite
      .prepare("insert into tasks (id, title, status, done_at) values (?, ?, 'done', ?)")
      .run(INSERTED_IDS.task, uniqueName("E2E task"), Date.now());
    sqlite.prepare("delete from integrations where provider = 'google_calendar'").run();
  });
}

function onboardingXp(): { count: number; total: number } {
  return withE2eDb((sqlite) => {
    const row = sqlite
      .prepare(
        "select count(*) as count, coalesce(sum(xp), 0) as total from xp_events where module = 'onboarding'",
      )
      .get() as { count: number; total: number };
    return { count: Number(row.count), total: Number(row.total) };
  });
}

test("setup checklist completes items, awards idempotent XP and hides with a toast", async ({
  page,
}) => {
  const keys = ["onboarding.status", "whatsnew.seen_version", "profile_name", ...TOUR_KEYS];
  const saved = snapshotSettings(keys);
  prepareTours(true);
  writeSetting("profile_name", "Aarav");
  insertCompletedChecklist();

  try {
    await clearChecklistStorage(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();

    await expect(page.getByRole("region", { name: "Getting started" })).toHaveCount(0);
    await expect(page.getByText("Setup complete")).toBeVisible();

    await expect.poll(() => onboardingXp()).toEqual({ count: 10, total: 325 });

    await page.reload();
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible();
    await expect(page.getByRole("region", { name: "Getting started" })).toHaveCount(0);
    expect(onboardingXp()).toEqual({ count: 10, total: 325 });
  } finally {
    cleanupChecklistData();
    withE2eDb((sqlite) => {
      sqlite.prepare("delete from vision where id = ?").run(INSERTED_IDS.vision);
    });
    restoreSettings(saved);
  }
});
