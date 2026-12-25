import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { expect, type Locator, type Page } from "@playwright/test";

export function withE2eDb<T>(fn: (sqlite: Database.Database) => T): T {
  const raw = process.env.DATABASE_PATH?.trim() || "./data/e2e.db";
  const dbPath = path.resolve(process.cwd(), raw);
  const sqlite = new Database(dbPath);
  try {
    sqlite.pragma("busy_timeout = 5000");
    return fn(sqlite);
  } finally {
    sqlite.close();
  }
}

/** Clears the signed-in user's agent state so agent specs do not depend on order. */
export function resetAgentState(
  options: {
    trackerLogs?: boolean;
    transactionNoteLike?: string;
    alertInbox?: "pending" | "all";
    systemTokens?: boolean;
  } = {},
): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from agent_actions").run();
    sqlite.prepare("delete from agent_messages").run();
    sqlite.prepare("delete from agent_usage").run();
    sqlite.prepare("delete from settings where key like 'agent.%'").run();
    sqlite.prepare("delete from settings where key like 'voice.%'").run();
    if (options.alertInbox === "all") {
      sqlite.prepare("delete from alert_inbox").run();
    } else {
      sqlite.prepare("delete from alert_inbox where status = 'pending'").run();
    }
    if (options.trackerLogs) {
      sqlite.prepare("delete from tracker_logs").run();
    }
    if (options.transactionNoteLike) {
      sqlite.prepare("delete from transactions where note like ?").run(options.transactionNoteLike);
    }
  });
  if (!options.systemTokens) return;
  const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
  const systemPath = process.env.SYSTEM_DATABASE_PATH?.trim()
    ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
    : dbPath.replace(/\.db$/i, ".system.db");
  const system = new Database(systemPath);
  try {
    system.pragma("busy_timeout = 5000");
    system.prepare("delete from api_tokens").run();
    system.prepare("delete from auth_attempts where key like 'agent:%'").run();
  } finally {
    system.close();
  }
}

/** Clears POST /api/backups throttles so specs that run backups do not block each other. */
export function clearBackupThrottle(): void {
  const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
  const systemPath = process.env.SYSTEM_DATABASE_PATH?.trim()
    ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
    : dbPath.replace(/\.db$/i, ".system.db");
  if (!fs.existsSync(systemPath)) return;
  const system = new Database(systemPath);
  try {
    system.pragma("busy_timeout = 5000");
    system.prepare("delete from auth_attempts where key like 'backups:run:%'").run();
  } finally {
    system.close();
  }
}

/**
 * Clears admin metadata tables in the system database so admin specs do not
 * inherit login events, outbox rows, audit rows, activity, errors or agent
 * runs from earlier specs. Never deletes accounts or settings.
 */
export function resetAdminState(): void {
  const dbPath = path.resolve(process.cwd(), process.env.DATABASE_PATH?.trim() || "./data/e2e.db");
  const systemPath = process.env.SYSTEM_DATABASE_PATH?.trim()
    ? path.resolve(process.cwd(), process.env.SYSTEM_DATABASE_PATH.trim())
    : dbPath.replace(/\.db$/i, ".system.db");
  if (!fs.existsSync(systemPath)) return;
  const system = new Database(systemPath);
  try {
    system.pragma("busy_timeout = 5000");
    for (const table of [
      "login_events",
      "admin_audit",
      "app_error_hits",
      "app_errors",
      "activity_events",
      "activity_daily",
      "agent_runs",
      "email_outbox",
    ]) {
      const exists = system
        .prepare("select name from sqlite_master where type = 'table' and name = ?")
        .get(table);
      if (exists) system.prepare(`delete from ${table}`).run();
    }
  } finally {
    system.close();
  }
}

/** Deletes today's daily quest row so a spec can exercise quest generation/clearing freshly. */
export function resetTodayDailyQuest(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from quests where date = ? and kind = 'daily'").run(todayISO());
  });
}

/** Clears today's workouts and daily quest so quest auto-progress starts from zero. */
export function resetTodayGymProgress(): void {
  const today = todayISO();
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from quests where date = ? and kind = 'daily'").run(today);
    sqlite
      .prepare(
        "delete from workout_sets where workout_id in (select id from workouts where date = ?)",
      )
      .run(today);
    sqlite.prepare("delete from workouts where date = ?").run(today);
  });
}

/** Clears personal records and their XP so each project can record a fresh PR. */
export function resetGymPrs(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from personal_records").run();
    sqlite.prepare("delete from xp_events where module = 'gym' and reason = 'pr.new'").run();
  });
}

/** Clears body metric rows and targets so per-project entry counts start at zero. */
export function resetBodyMetrics(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from body_metrics").run();
    sqlite.prepare("delete from settings where key like 'body.target.%'").run();
  });
}

/** Clears today's daily reflection, journal and top 3 so checks start from a blank day. */
export function resetTodayDailyEntry(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from daily_entries where date = ?").run(todayISO());
  });
}

/** Removes budgets for the current month so each project can add its own limits. */
export function resetCurrentMonthBudgets(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from budgets where month = ?").run(todayISO().slice(0, 7));
  });
}

/** Clears current-month transactions, budgets and recurring rules for exact finance totals. */
export function resetCurrentMonthFinance(): void {
  const month = todayISO().slice(0, 7);
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from transactions where date like ?").run(`${month}-%`);
    sqlite.prepare("delete from budgets where month = ?").run(month);
    sqlite.prepare("delete from recurring_transactions").run();
  });
}

/** Clears savings goals and contributions so a goal's savings total matches the page exactly. */
export function resetSavings(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from savings_entries").run();
    sqlite.prepare("delete from savings_goals").run();
  });
}

/** Clears learning sessions so month/week study totals start from zero. */
export function resetLearningSessions(): void {
  withE2eDb((sqlite) => {
    sqlite.prepare("delete from learning_sessions").run();
  });
}

/** Returns the database id of a goal by its unique title. */
export function getGoalIdByTitle(title: string): string {
  return withE2eDb((sqlite) => {
    const row = sqlite.prepare("select id from goals where title = ? limit 1").get(title) as
      { id: string } | undefined;
    if (!row) throw new Error(`Goal not found: ${title}`);
    return row.id;
  });
}

/** True when the current Playwright project uses the mobile (Pixel 7) viewport. */
export function isMobilePage(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1280) < 768;
}

export function uniqueName(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function plannerYear(): number {
  return Math.max(2027, Number(todayISO().slice(0, 4)));
}

export function longDate(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(Date.UTC(year, month - 1, day)));
}

export function formatDateWithWeekday(iso: string): string {
  const [year, month, day] = iso.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const weekday = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
  }).format(date);
  const formatted = new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
  return `${weekday}, ${formatted}`;
}

export async function createTracker(
  page: Page,
  options: {
    name: string;
    kind: "Done / yes-no" | "Count" | "Duration" | "Number";
    unit?: string;
    target?: string;
    period?: "Day" | "Week" | "Month";
  },
): Promise<void> {
  await page.goto("/hobbies");
  await page
    .getByRole("button", { name: /New tracker|Add a tracker/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("Name").fill(options.name);
  await dialog.getByLabel("Kind").selectOption({ label: options.kind });
  if (options.kind !== "Done / yes-no") {
    if (options.unit) await dialog.getByLabel("Unit").fill(options.unit);
    if (options.target) await dialog.getByLabel("Target").fill(options.target);
    if (options.period) await dialog.getByLabel("Per").selectOption({ label: options.period });
  }
  await dialog.getByRole("button", { name: "Add tracker" }).click();
  await expect(dialog).toBeHidden();
  await page.reload();
  await waitForHydrated(page);
  await expect(page.getByRole("link", { name: options.name, exact: true })).toBeVisible();
}

/**
 * Waits until React has hydrated the current document, so client-side links,
 * controlled inputs and onClick handlers are wired before interacting.
 */
export async function waitForHydrated(page: Page, timeout = 20_000): Promise<void> {
  await page.waitForFunction(
    () => {
      const elements = Array.from(
        document.querySelectorAll('a[href], button, input:not([type="hidden"]), select, textarea'),
      );
      if (elements.length === 0) return false;
      return elements.every((element) =>
        Object.keys(element).some(
          (key) => key.startsWith("__reactProps$") || key.startsWith("__reactFiber$"),
        ),
      );
    },
    undefined,
    { timeout },
  );
  await page
    .evaluate(
      () =>
        new Promise<void>((resolve) => {
          requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
        }),
    )
    .catch(() => undefined);
}

export async function expectNoPageErrors(page: Page): Promise<void> {
  await expect(page.locator("body")).not.toContainText("Application error");
  await expect(page.locator("body")).not.toContainText("This page could not be found");
}

/** Opens the finance quick-add form (inline on desktop, sticky button + sheet on mobile). */
export async function openQuickAddForm(page: Page): Promise<Locator> {
  if (isMobilePage(page)) {
    const addButton = page.getByRole("button", { name: "Add transaction" }).last();
    await expect(addButton).toBeVisible();
    await addButton.click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    return dialog;
  }
  return page
    .locator("form", { has: page.getByRole("button", { name: /^Add (expense|income)$/ }) })
    .first();
}

/** Locates a transaction row in whichever layout (table on desktop, list on mobile) is rendered. */
export function transactionRow(page: Page, note: string): Locator {
  const tag = isMobilePage(page) ? "li" : "tr";
  return page.locator(tag, { hasText: note }).first();
}

/** Opens the body metrics form (inline section on desktop, bottom sheet on mobile). */
export async function openBodyLogForm(page: Page): Promise<Locator> {
  if (isMobilePage(page)) {
    await page.getByRole("button", { name: "Log metrics" }).first().click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    return dialog;
  }
  return page
    .locator("section", { has: page.getByRole("heading", { name: "Log metrics" }) })
    .locator("form")
    .first();
}

/** Opens the learning session logger (inline section on desktop, sheet on mobile). */
export async function openLearningLogger(page: Page): Promise<Locator> {
  if (isMobilePage(page)) {
    await page.getByRole("button", { name: "Log session" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    return dialog;
  }
  return page.locator("#study-session");
}

export const E2E_PASSWORD = process.env.E2E_PASSWORD ?? "e2e";

/** Opens the collapsed "Owner password" fallback section on /login. */
export async function openOwnerPasswordForm(page: Page): Promise<Locator> {
  await waitForHydrated(page);
  const toggle = page.getByRole("button", { name: "Owner password" });
  await expect(toggle).toBeVisible();
  if ((await toggle.getAttribute("aria-expanded")) !== "true") {
    await toggle.click();
  }
  const panel = page.locator("#owner-password-panel");
  await expect(panel).toBeVisible();
  return panel;
}

export async function submitOwnerPassword(
  page: Page,
  password: string = E2E_PASSWORD,
): Promise<void> {
  const panel = await openOwnerPasswordForm(page);
  await panel.getByLabel("Owner password", { exact: true }).fill(password);
  await panel.getByRole("button", { name: "Sign in with owner password" }).click();
}

/** Signs in with the legacy APP_PASSWORD owner fallback from /login. */
export async function signInWithOwnerPassword(
  page: Page,
  password: string = E2E_PASSWORD,
): Promise<void> {
  await page.goto("/login");
  await submitOwnerPassword(page, password);
}

/** Opens the Ask Lifevels header overflow menu and returns the menu locator. */
export async function openAgentOptionsMenu(page: Page): Promise<Locator> {
  const panel = page.getByTestId("agent-panel");
  const trigger = panel.getByRole("button", { name: "Chat options" });
  await expect(trigger).toBeVisible();
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    await trigger.click();
  }
  const menu = panel.getByTestId("agent-options-menu");
  await expect(menu).toBeVisible();
  return menu;
}
