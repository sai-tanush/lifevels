import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let achievementsMod: typeof import("../achievements");
let settingsMod: typeof import("../hunterSettings");
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hunter-achievements-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  achievementsMod = await import("../achievements");
  settingsMod = await import("../hunterSettings");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("achievement evaluation", () => {
  it("unlocks achievements from existing records and is idempotent", async () => {
    await dbMod.db.insert(schemaMod.workouts).values({
      date: "2026-12-20",
      type: "strength",
      durationMin: 45,
    });
    await dbMod.db.insert(schemaMod.xpEvents).values({
      module: "gym",
      sourceId: "seed",
      reason: "workout.finish",
      xp: 80_000,
    });

    const first = await achievementsMod.checkAchievements();
    const keys = first.map((def) => def.key);
    expect(keys).toContain("first-blood");
    expect(keys).toContain("rank-d");
    expect(keys).toContain("rank-c");

    const second = await achievementsMod.checkAchievements();
    expect(second).toEqual([]);

    const states = await achievementsMod.getAchievements();
    const unlocked = states.filter((state) => state.unlockedAt);
    expect(unlocked.map((state) => state.def.key)).toEqual(
      expect.arrayContaining(["first-blood", "rank-d", "rank-c"]),
    );
    const locked = states.find((state) => !state.unlockedAt);
    expect(locked?.def.hint.length).toBeGreaterThan(0);
  });

  it("offers earned rank titles and persists the selected title", async () => {
    const initial = await achievementsMod.getHunterTitles();
    expect(initial.options.map((option) => option.title)).toEqual(
      expect.arrayContaining(["Initiate", "Awakened", "Ranger"]),
    );
    expect(initial.options.some((option) => option.title === "Ascendant")).toBe(false);
    expect(initial.active).toBe("Ranger");

    await settingsMod.setHunterTitle("First Blood");
    const afterSelect = await achievementsMod.getHunterTitles();
    expect(afterSelect.active).toBe("First Blood");

    await settingsMod.setHunterTitle("Ascendant");
    const afterInvalid = await achievementsMod.getHunterTitles();
    expect(afterInvalid.active).toBe("Ranger");
  });
});
