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
  "alert_inbox",
  "external_activities",
  "personal_records",
  "vision",
];

function exec(sql: string, ...params: unknown[]) {
  client.sqlite.prepare(sql).run(...params);
}

function snapshotDb(): Record<string, unknown[]> {
  const tables = (
    client.sqlite
      .prepare("select name from sqlite_master where type = 'table' and name not like 'sqlite_%'")
      .all() as Array<{ name: string }>
  )
    .map((row) => row.name)
    .sort();
  const snapshot: Record<string, unknown[]> = {};
  for (const table of tables) {
    snapshot[table] = client.sqlite.prepare(`select * from "${table}"`).all();
  }
  return snapshot;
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

/** Legacy owner database: old seeded trackers plus the first-boot seed marker. */
function seedLegacyTrackers() {
  const createdAt = Date.now() - 60_000;
  ["Badminton", "Reading", "Meditation"].forEach((name, index) => {
    exec(
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
      `legacy-${index}`,
      name,
      name === "Badminton" ? "duration" : name === "Reading" ? "count" : "bool",
      index + 1,
      createdAt,
      createdAt,
    );
  });
  exec(
    "insert into settings (key, value, updated_at) values ('system.seeded_at', ?, ?)",
    new Date(Date.now() - 30_000).toISOString(),
    Date.now(),
  );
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

  it("never redirects a populated, terminal or unknown status", () => {
    for (const status of [null, "pending", "in_progress", "completed", "skipped"]) {
      expect(onboarding.shouldShowWelcomeFor({ onboardingStatus: status, hasUserData: true })).toBe(
        false,
      );
    }
    for (const status of ["completed", "skipped", "archived", "done", ""]) {
      expect(onboarding.shouldShowWelcomeFor({ onboardingStatus: status, hasUserData: false })).toBe(
        false,
      );
    }
  });
});

describe("shouldShowWelcome", () => {
  it("treats a freshly seeded database with no content as empty", async () => {
    seedMod.seedDefaults(client.db);
    expect(await onboarding.shouldShowWelcome()).toBe(true);
    expect(await onboarding.isDatabaseEmpty()).toBe(true);
  });

  it("ignores onboarding, tour, whatsnew and system bookkeeping settings", async () => {
    seedMod.seedDefaults(client.db);
    const bookkeeping: Array<[string, string]> = [
      ["onboarding.status", "pending"],
      ["onboarding.step", "3"],
      ["onboarding.sample_data", "0"],
      ["tour.dashboard.seen", "1"],
      ["tour.auto.day", "2027-01-01"],
      ["whatsnew.seen_version", "2026.12"],
      ["system.seeded_at", new Date().toISOString()],
      ["trackers.user_created", "1"],
    ];
    for (const [key, value] of bookkeeping) {
      exec(
        "insert into settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value",
        key,
        value,
        Date.now(),
      );
    }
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
    exec("update settings set value = 'archived' where key = 'onboarding.status'");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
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

    exec("insert into vision (id, year, theme) values ('v1', 2027, 'Quiet progress')");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from vision where id = 'v1'");

    expect(await onboarding.shouldShowWelcome()).toBe(true);
  });

  it("counts a changed setting, and ignores settings left at their defaults", async () => {
    seedMod.seedDefaults(client.db);
    expect(await onboarding.shouldShowWelcome()).toBe(true);

    exec("update settings set value = 'Europe/Berlin' where key = 'timezone'");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    expect(await onboarding.isDatabaseEmpty()).toBe(false);

    exec("update settings set value = 'Asia/Kolkata' where key = 'timezone'");
    expect(await onboarding.shouldShowWelcome()).toBe(true);

    // Explicitly writing the defaults still counts as an untouched planner.
    exec(
      "insert into settings (key, value, updated_at) values ('hunter.enabled', 'true', ?)",
      Date.now(),
    );
    exec(
      "insert into settings (key, value, updated_at) values ('profile_name', 'Hunter', ?)",
      Date.now(),
    );
    expect(await onboarding.shouldShowWelcome()).toBe(true);

    exec("update settings set value = 'Arjun' where key = 'profile_name'");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
  });
});

describe("legacy owner database fixtures", () => {
  const fixtures: Array<{ label: string; seed: () => void }> = [
    {
      label: "a handful of tasks",
      seed: () => {
        for (let index = 1; index <= 3; index += 1) {
          exec(
            "insert into tasks (id, title, status) values (?, ?, ?)",
            `task-${index}`,
            `Task ${index}`,
            index === 1 ? "done" : "todo",
          );
        }
      },
    },
    {
      label: "a few finance rows",
      seed: () => {
        const category = client.sqlite
          .prepare("select id from fin_categories where name = 'Food' and type = 'expense'")
          .get() as { id: string };
        exec(
          "insert into fin_accounts (id, name, opening_date) values ('acc-1', 'Everyday', '2026-01-01')",
        );
        exec(
          "insert into transactions (id, date, amount_paise, type, category_id, account_id) values ('tx-1', '2026-12-20', 25000, 'expense', ?, 'acc-1')",
          category.id,
        );
        exec(
          "insert into budgets (id, category_id, month, limit_paise) values ('bud-1', ?, '2026-12', 500000)",
          category.id,
        );
      },
    },
    {
      label: "a single goal",
      seed: () => {
        exec(
          "insert into goals (id, title, level, period_start, period_end) values ('goal-1', 'Read more', 'year', '2027-01-01', '2027-12-31')",
        );
      },
    },
    {
      label: "only habit logs",
      seed: () => {
        exec(
          "insert into tracker_logs (id, tracker_id, date, value) values ('log-1', 'legacy-1', '2026-12-24', 25)",
        );
      },
    },
    {
      label: "a daily journal entry",
      seed: () => {
        exec(
          "insert into daily_entries (date, journal) values ('2026-12-24', 'Quiet day.')",
        );
      },
    },
    {
      label: "a vision statement",
      seed: () => {
        exec(
          "insert into vision (id, year, theme, statement) values ('vision-1', 2027, 'Build slowly', 'Read every evening.')",
        );
      },
    },
    {
      label: "a bank alert",
      seed: () => {
        exec(
          "insert into alert_inbox (id, message_id, received_at, narration, status) values ('alert-1', 'msg-1', ?, 'Paid at cafe', 'pending')",
          Date.now(),
        );
      },
    },
    {
      label: "an imported Strava activity",
      seed: () => {
        exec(
          "insert into external_activities (id, provider, external_id, kind, started_at, duration_sec) values ('ext-1', 'strava', 'act-1', 'Run', ?, 1800)",
          Date.now(),
        );
      },
    },
    {
      label: "a personal record",
      seed: () => {
        const exercise = client.sqlite
          .prepare("select id from exercises limit 1")
          .get() as { id: string };
        exec(
          "insert into personal_records (id, exercise_id, metric, value, date) values ('pr-1', ?, 'weight', 60, '2026-12-20')",
          exercise.id,
        );
      },
    },
    {
      label: "a settings change",
      seed: () => {
        exec("update settings set value = 'Europe/Berlin' where key = 'timezone'");
      },
    },
  ];

  for (const fixture of fixtures) {
    it(`never redirects or rewrites data with legacy trackers plus ${fixture.label}`, async () => {
      seedMod.seedDefaults(client.db);
      seedLegacyTrackers();
      fixture.seed();

      const before = snapshotDb();
      expect(await onboarding.shouldShowWelcome()).toBe(false);
      expect(await onboarding.isDatabaseEmpty()).toBe(false);
      // A restart against an already-seeded legacy DB does nothing.
      expect(seedMod.seedDefaultsOnFirstBoot(client.db)).toBe(false);
      expect(snapshotDb()).toEqual(before);
    });
  }
});
