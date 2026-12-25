import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { SEEDED_TRACKER_NAMES } from "@/lib/onboarding-catalog";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-tracker-seed-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

type ProgressModule = typeof import("./onboarding-progress");
type OnboardingModule = typeof import("./onboarding");
type ClientModule = typeof import("@/server/db/client");

let progress: ProgressModule;
let onboarding: OnboardingModule;
let client: ClientModule;

const SEEDED_AT = new Date(Date.now() + 10_000).toISOString();

function exec(sql: string, ...params: unknown[]) {
  client.sqlite.prepare(sql).run(...params);
}

function insertLegacySeededTrackers() {
  const createdAt = Date.now() - 60_000;
  SEEDED_TRACKER_NAMES.forEach((name, index) => {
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
    SEEDED_AT,
    Date.now(),
  );
}

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  client = await import("@/server/db/client");
  onboarding = await import("./onboarding");
  progress = await import("./onboarding-progress");
});

beforeEach(() => {
  client.sqlite.pragma("foreign_keys = OFF");
  for (const table of ["trackers", "tracker_logs", "settings", "xp_events"]) {
    client.sqlite.prepare(`delete from ${table}`).run();
  }
  client.sqlite.pragma("foreign_keys = ON");
});

afterAll(() => {
  try {
    client.sqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("tracker checklist detection", () => {
  it("counts a Reading tracker picked in the wizard for a fresh account", async () => {
    await onboarding.saveTrackersStep({ presets: ["reading"], screenTime: false });
    const facts = await progress.loadOnboardingChecklistFacts();
    expect(facts.nonSeededTrackers).toBe(1);
    const checklist = await progress.syncOnboardingChecklist();
    expect(checklist.items.find((item) => item.key === "tracker")?.done).toBe(true);
  });

  it("ignores the three legacy seeded trackers when they are all that exists", async () => {
    insertLegacySeededTrackers();
    const facts = await progress.loadOnboardingChecklistFacts();
    expect(facts.nonSeededTrackers).toBe(0);
    const checklist = await progress.syncOnboardingChecklist();
    expect(checklist.items.find((item) => item.key === "tracker")?.done).toBe(false);
  });

  it("counts a user tracker in a legacy database", async () => {
    insertLegacySeededTrackers();
    exec(
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
      "user-1",
      "Piano",
      "count",
      4,
      Date.now() - 120_000,
      Date.now() - 120_000,
    );
    const facts = await progress.loadOnboardingChecklistFacts();
    expect(facts.nonSeededTrackers).toBe(1);
  });

  it("counts a default-named tracker created after the seed time", async () => {
    exec(
      "insert into settings (key, value, updated_at) values ('system.seeded_at', ?, ?)",
      new Date(Date.now() - 60_000).toISOString(),
      Date.now(),
    );
    exec(
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
      "fresh-1",
      "Reading",
      "count",
      1,
      Date.now(),
      Date.now(),
    );
    const facts = await progress.loadOnboardingChecklistFacts();
    expect(facts.nonSeededTrackers).toBe(1);
  });

  it("keeps legacy seeded trackers ignored while other planner data exists", async () => {
    insertLegacySeededTrackers();
    exec(
      "insert into tasks (id, title, status) values ('t1', 'Existing task', 'done')",
    );
    exec(
      "insert into goals (id, title, level, period_start, period_end) values ('g1', 'Existing goal', 'year', '2027-01-01', '2027-12-31')",
    );
    exec(
      "insert into transactions (id, date, amount_paise, type) values ('tx1', '2026-12-20', 1000, 'expense')",
    );
    const facts = await progress.loadOnboardingChecklistFacts();
    expect(facts.nonSeededTrackers).toBe(0);
    const checklist = await progress.syncOnboardingChecklist();
    expect(checklist.items.find((item) => item.key === "tracker")?.done).toBe(false);
    expect(checklist.items.find((item) => item.key === "task")?.done).toBe(true);

    client.sqlite.prepare("delete from tasks").run();
    client.sqlite.prepare("delete from goals").run();
    client.sqlite.prepare("delete from transactions").run();
  });

  it("ignores default-named trackers when the database never had a seed marker", async () => {
    SEEDED_TRACKER_NAMES.forEach((name, index) => {
      exec(
        "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values (?, ?, ?, ?, ?, ?)",
        `legacy-${index}`,
        name,
        name === "Badminton" ? "duration" : name === "Reading" ? "count" : "bool",
        index + 1,
        Date.now() - 60_000,
        Date.now() - 60_000,
      );
    });
    expect((await progress.loadOnboardingChecklistFacts()).nonSeededTrackers).toBe(0);

    exec(
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values ('user-1', 'Piano', 'count', 4, ?, ?)",
      Date.now() - 120_000,
      Date.now() - 120_000,
    );
    expect((await progress.loadOnboardingChecklistFacts()).nonSeededTrackers).toBe(1);
  });

  it("ignores default-named trackers when the seed marker is malformed", async () => {
    insertLegacySeededTrackers();
    exec("update settings set value = 'not-a-date' where key = 'system.seeded_at'");
    expect((await progress.loadOnboardingChecklistFacts()).nonSeededTrackers).toBe(0);

    exec(
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values ('user-1', 'Piano', 'count', 4, ?, ?)",
      Date.now() - 120_000,
      Date.now() - 120_000,
    );
    expect((await progress.loadOnboardingChecklistFacts()).nonSeededTrackers).toBe(1);
  });

  it("treats a tracker created at the exact seed timestamp as legacy", async () => {
    const seededMs = Date.now();
    exec(
      "insert into settings (key, value, updated_at) values ('system.seeded_at', ?, ?)",
      new Date(seededMs).toISOString(),
      Date.now(),
    );
    exec(
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values ('edge-1', 'Reading', 'count', 1, ?, ?)",
      seededMs,
      seededMs,
    );
    expect((await progress.loadOnboardingChecklistFacts()).nonSeededTrackers).toBe(0);

    exec(
      "insert into trackers (id, name, kind, sort_order, created_at, updated_at) values ('edge-2', 'Meditation', 'bool', 2, ?, ?)",
      seededMs + 1,
      seededMs + 1,
    );
    expect((await progress.loadOnboardingChecklistFacts()).nonSeededTrackers).toBe(1);
  });

  it("does not rewrite legacy tracker rows on first-boot seeding", async () => {
    insertLegacySeededTrackers();
    const seedMod = await import("@/server/db/seed");
    const before = client.sqlite.prepare("select * from trackers order by id").all();
    expect(seedMod.seedDefaultsOnFirstBoot(client.db)).toBe(false);
    expect(client.sqlite.prepare("select * from trackers order by id").all()).toEqual(before);

    // Older databases that never got a seed marker still keep their trackers.
    exec("insert into areas (id, name) values ('legacy-area', 'Health')");
    exec("delete from settings where key = 'system.seeded_at'");
    expect(seedMod.seedDefaultsOnFirstBoot(client.db)).toBe(false);
    expect(client.sqlite.prepare("select * from trackers order by id").all()).toEqual(before);
    exec("delete from areas where id = 'legacy-area'");
  });
});
