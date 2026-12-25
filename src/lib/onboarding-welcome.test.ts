import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-welcome-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

type OnboardingModule = typeof import("./onboarding");
type ClientModule = typeof import("@/server/db/client");
type SeedModule = typeof import("@/server/db/seed");

let onboarding: OnboardingModule;
let client: ClientModule;
let seedMod: SeedModule;

const CONTENT_TABLES = [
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
  "transactions",
  "budgets",
  "fin_accounts",
  "fin_pockets",
  "fin_transfers",
  "recurring_transactions",
  "inv_holdings",
  "inv_valuations",
  "savings_goals",
  "savings_entries",
  "workouts",
  "categorize_rules",
  "integrations",
];

function exec(sql: string, ...params: unknown[]) {
  client.sqlite.prepare(sql).run(...params);
}

function clearContent() {
  client.sqlite.pragma("foreign_keys = OFF");
  for (const table of [...CONTENT_TABLES, "settings"]) {
    client.sqlite.prepare(`delete from ${table}`).run();
  }
  client.sqlite
    .prepare(
      "delete from areas where name not in ('Health','Career','Finance','Learning','Hobbies','Relationships')",
    )
    .run();
  client.sqlite.pragma("foreign_keys = ON");
}

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  client = await import("@/server/db/client");
  seedMod = await import("@/server/db/seed");
  onboarding = await import("./onboarding");
});

beforeEach(() => {
  clearContent();
});

afterAll(() => {
  try {
    client.sqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("shouldShowWelcomeFor", () => {
  it("shows the wizard only for an open onboarding with no content", () => {
    expect(onboarding.shouldShowWelcomeFor({ onboardingStatus: null, hasUserData: false })).toBe(
      true,
    );
    expect(
      onboarding.shouldShowWelcomeFor({ onboardingStatus: "pending", hasUserData: false }),
    ).toBe(true);
    expect(
      onboarding.shouldShowWelcomeFor({ onboardingStatus: "in_progress", hasUserData: false }),
    ).toBe(true);
  });

  it("never redirects a populated or terminal database", () => {
    for (const status of [null, "pending", "in_progress", "completed", "skipped"]) {
      expect(onboarding.shouldShowWelcomeFor({ onboardingStatus: status, hasUserData: true })).toBe(
        false,
      );
    }
    expect(
      onboarding.shouldShowWelcomeFor({ onboardingStatus: "completed", hasUserData: false }),
    ).toBe(false);
    expect(
      onboarding.shouldShowWelcomeFor({ onboardingStatus: "skipped", hasUserData: false }),
    ).toBe(false);
  });
});

describe("shouldShowWelcome", () => {
  it("treats a freshly seeded database with no content as empty", async () => {
    seedMod.seedDefaults(client.db);
    expect(await onboarding.shouldShowWelcome()).toBe(true);
    expect(await onboarding.isDatabaseEmpty()).toBe(true);
  });

  it("respects completed and skipped onboarding status", async () => {
    exec(
      "insert into settings (key, value, updated_at) values ('onboarding.status', 'completed', ?)",
      Date.now(),
    );
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("update settings set value = 'skipped' where key = 'onboarding.status'");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("update settings set value = 'in_progress' where key = 'onboarding.status'");
    expect(await onboarding.shouldShowWelcome()).toBe(true);
  });

  it("never redirects when a task, goal, finance row or non-default area exists", async () => {
    exec("insert into tasks (id, title) values ('t1', 'A task')");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from tasks where id = 't1'");

    exec(
      "insert into goals (id, title, level, period_start, period_end) values ('g1', 'A goal', 'year', '2027-01-01', '2027-12-31')",
    );
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from goals where id = 'g1'");

    exec(
      "insert into transactions (id, date, amount_paise, type) values ('tx1', '2027-01-01', 100, 'expense')",
    );
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from transactions where id = 'tx1'");

    exec(
      "insert into fin_accounts (id, name, opening_date) values ('a1', 'Everyday', '2027-01-01')",
    );
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from fin_accounts where id = 'a1'");

    exec("insert into fin_categories (id, name, type) values ('c1', 'Custom category', 'expense')");
    exec(
      "insert into budgets (id, category_id, month, limit_paise) values ('b1', 'c1', '2027-01', 1000)",
    );
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from budgets where id = 'b1'");
    exec("delete from fin_categories where id = 'c1'");

    exec("insert into areas (id, name) values ('area1', 'Creativity')");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from areas where id = 'area1'");

    expect(await onboarding.shouldShowWelcome()).toBe(true);
  });
});
