import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { todayISO } from "@/lib/dates";
import { plannerYear } from "@/components/planning/goal-periods";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-checklist-xp-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

type ProgressModule = typeof import("./onboarding-progress");
type ClientModule = typeof import("@/server/db/client");
type AwardModule = typeof import("@/server/gamification/award");

let progressMod: ProgressModule;
let client: ClientModule;
let awardMod: AwardModule;

function exec(sql: string, ...params: unknown[]) {
  client.sqlite.prepare(sql).run(...params);
}

function onboardingXpRows() {
  return client.sqlite
    .prepare(
      "select source_id as sourceId, reason, xp from xp_events where module = 'onboarding' order by source_id",
    )
    .all() as Array<{ sourceId: string; reason: string; xp: number }>;
}

beforeAll(async () => {
  const migrate = await import("@/server/db/migrate");
  migrate.runMigrations();
  client = await import("@/server/db/client");
  awardMod = await import("@/server/gamification/award");
  progressMod = await import("./onboarding-progress");
});

afterAll(() => {
  try {
    client.sqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("onboarding checklist XP", () => {
  it("registers onboarding XP rules", () => {
    expect(awardMod.XP_RULES["onboarding.step"]).toBe(25);
    expect(awardMod.XP_RULES["onboarding.complete"]).toBe(100);
  });

  it("computes items from the real database and awards nothing when empty", async () => {
    const result = await progressMod.syncOnboardingChecklist();
    expect(result.total).toBe(9);
    expect(result.done).toBe(0);
    expect(result.complete).toBe(false);
    expect(result.items).toHaveLength(10);
    expect(onboardingXpRows()).toHaveLength(0);
  });

  it("awards 25 XP per completed item and a 100 XP bonus, idempotently", async () => {
    const year = plannerYear(todayISO());
    const month = todayISO().slice(0, 7);

    exec("insert into vision (id, year, theme) values (?, ?, ?)", "v-overall", year, "Steady year");
    exec(
      "insert into goals (id, title, level, period_start, period_end) values (?, ?, ?, ?, ?)",
      "goal-year",
      "Read every week",
      "year",
      `${year}-01-01`,
      `${year}-12-31`,
    );
    exec("insert into trackers (id, name, kind) values (?, ?, ?)", "tracker-own", "Piano", "count");
    exec("insert into fin_categories (id, name, type) values (?, ?, ?)", "cat-food", "Food", "expense");
    exec(
      "insert into budgets (id, category_id, month, limit_paise) values (?, ?, ?, ?)",
      "budget-1",
      "cat-food",
      month,
      500000,
    );
    exec(
      "insert into fin_accounts (id, name, opening_date) values (?, ?, ?)",
      "acct-1",
      "Everyday",
      `${year}-01-01`,
    );
    exec(
      "insert into transactions (id, date, amount_paise, type) values (?, ?, ?, ?)",
      "tx-1",
      todayISO(),
      12000,
      "expense",
    );
    exec(
      "insert into workouts (id, date) values (?, ?)",
      "workout-1",
      todayISO(),
    );
    exec(
      "insert into tasks (id, title, status, done_at) values (?, ?, ?, ?)",
      "task-1",
      "First task",
      "done",
      Date.now(),
    );
    exec(
      "insert into settings (key, value, updated_at) values (?, ?, ?)",
      "profile_name",
      "Aarav",
      Date.now(),
    );

    const first = await progressMod.syncOnboardingChecklist();
    expect(first.done).toBe(9);
    expect(first.complete).toBe(true);
    expect(first.items.find((item) => item.key === "calendar")?.done).toBe(false);

    const rows = onboardingXpRows();
    expect(rows).toHaveLength(10);
    expect(rows.filter((row) => row.reason === "onboarding.step")).toHaveLength(9);
    expect(rows.filter((row) => row.reason === "onboarding.step").every((row) => row.xp === 25)).toBe(
      true,
    );
    const bonus = rows.find((row) => row.reason === "onboarding.complete");
    expect(bonus?.xp).toBe(100);
    expect(rows.reduce((sum, row) => sum + row.xp, 0)).toBe(325);

    const second = await progressMod.syncOnboardingChecklist();
    expect(second.complete).toBe(true);
    expect(onboardingXpRows()).toHaveLength(10);
    expect(onboardingXpRows().reduce((sum, row) => sum + row.xp, 0)).toBe(325);
  });
});
