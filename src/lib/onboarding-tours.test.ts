import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-onboarding-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

type OnboardingModule = typeof import("./onboarding");
type SettingsModule = typeof import("@/server/settings");
type ClientModule = typeof import("@/server/db/client");

let onboarding: OnboardingModule;
let settingsMod: SettingsModule;
let client: ClientModule;

function exec(sql: string, ...params: unknown[]) {
  client.sqlite.prepare(sql).run(...params);
}

beforeAll(async () => {
  const migrate = await import("@/server/db/migrate");
  migrate.runMigrations();
  client = await import("@/server/db/client");
  settingsMod = await import("@/server/settings");
  onboarding = await import("./onboarding");
});

afterAll(() => {
  try {
    client.sqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("shouldShowWelcome", () => {
  it("is true for an empty database and ignores seeded trackers", async () => {
    expect(await onboarding.shouldShowWelcome()).toBe(true);
    exec(
      "insert into trackers (id, name, kind) values (?, ?, ?)",
      "seed-1",
      "Badminton",
      "duration",
    );
    exec("insert into trackers (id, name, kind) values (?, ?, ?)", "seed-2", "Reading", "count");
    exec("insert into trackers (id, name, kind) values (?, ?, ?)", "seed-3", "Meditation", "bool");
    expect(await onboarding.shouldShowWelcome()).toBe(true);
  });

  it("is false when the user has their own data", async () => {
    exec("insert into trackers (id, name, kind) values (?, ?, ?)", "own-1", "Piano", "count");
    expect(await onboarding.shouldShowWelcome()).toBe(false);

    exec("delete from trackers where id = ?", "own-1");
    exec(
      "insert into goals (id, title, level, period_start, period_end) values (?, ?, ?, ?, ?)",
      "g-1",
      "Run a half marathon",
      "year",
      "2027-01-01",
      "2027-12-31",
    );
    expect(await onboarding.shouldShowWelcome()).toBe(false);

    exec("delete from goals where id = ?", "g-1");
    exec(
      "insert into fin_accounts (id, name, opening_date) values (?, ?, ?)",
      "a-1",
      "Everyday",
      "2027-01-01",
    );
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    exec("delete from fin_accounts where id = ?", "a-1");
  });

  it("respects an explicit terminal status on an empty database", async () => {
    await settingsMod.setSetting(onboarding.ONBOARDING_KEYS.status, "completed");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    await settingsMod.setSetting(onboarding.ONBOARDING_KEYS.status, "skipped");
    expect(await onboarding.shouldShowWelcome()).toBe(false);
    await settingsMod.setSetting(onboarding.ONBOARDING_KEYS.status, "pending");
    expect(await onboarding.shouldShowWelcome()).toBe(true);
    await settingsMod.setSetting(onboarding.ONBOARDING_KEYS.status, "in_progress");
    expect(await onboarding.shouldShowWelcome()).toBe(true);
  });

  it("exports the shared contract constants", () => {
    expect(onboarding.TOUR_IDS).toEqual(["dashboard", "daily", "goals", "finance", "gym"]);
    expect(onboarding.ONBOARDING_KEYS.status).toBe("onboarding.status");
    expect(onboarding.ONBOARDING_KEYS.step).toBe("onboarding.step");
    expect(onboarding.ONBOARDING_KEYS.whatsnewSeenVersion).toBe("whatsnew.seen_version");
    expect(onboarding.ONBOARDING_KEYS.hunterEnabled).toBe("hunter.enabled");
    expect(onboarding.ONBOARDING_KEYS.sampleData).toBe("onboarding.sample_data");
    expect(onboarding.ONBOARDING_KEYS.tourSeen("dashboard")).toBe("tour.dashboard.seen");
    expect(onboarding.ONBOARDING_KEYS.tour.gym).toBe("tour.gym.seen");
  });
});
