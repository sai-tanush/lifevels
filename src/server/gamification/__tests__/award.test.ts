import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let awardMod: typeof import("../award");
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let curveMod: typeof import("../curve");
let playerMod: typeof import("../player");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "hunter-gamification-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  awardMod = await import("../award");
  curveMod = await import("../curve");
  playerMod = await import("../player");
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

describe("award rules", () => {
  it("writes a single xp_events row per (module, sourceId, reason)", async () => {
    const first = await awardMod.award({
      module: "gym",
      sourceId: "quest-1",
      reason: "quest.daily",
    });
    expect(first).toEqual({ xp: 150, created: true });

    const second = await awardMod.award({
      module: "gym",
      sourceId: "quest-1",
      reason: "quest.daily",
    });
    expect(second).toEqual({ xp: 150, created: false });

    const rows = dbMod.db
      .select()
      .from(schemaMod.xpEvents)
      .all()
      .filter(
        (row) =>
          row.module === "gym" && row.sourceId === "quest-1" && row.reason === "quest.daily",
      );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.xp).toBe(150);
  });

  it("allows the same sourceId with a different reason and module", async () => {
    const pr = await awardMod.award({
      module: "gym",
      sourceId: "shared-id",
      reason: "pr.new",
      stat: "STR",
    });
    expect(pr.xp).toBe(100);

    const otherModule = await awardMod.award({
      module: "tasks",
      sourceId: "shared-id",
      reason: "task.done",
    });
    expect(otherModule.xp).toBe(10);

    const row = dbMod.db
      .select()
      .from(schemaMod.xpEvents)
      .all()
      .find(
        (event) =>
          event.module === "gym" && event.sourceId === "shared-id" && event.reason === "pr.new",
      );
    expect(row?.stat).toBe("STR");
  });

  it("uses the rules table for known reasons", async () => {
    const cases: Array<[string, number]> = [
      ["task.done", 10],
      ["task.done.p1", 25],
      ["tracker.log", 10],
      ["transaction.log", 2],
      ["budget.month_kept", 200],
      ["dungeon.clear", 500],
      ["pr.new", 100],
    ];
    const seen = new Set<string>();
    for (const [reason, expected] of cases) {
      if (seen.has(reason)) continue;
      seen.add(reason);
      const result = await awardMod.award({
        module: reason.startsWith("dungeon") || reason === "pr.new" ? "gym" : "tasks",
        sourceId: `rule-${reason}`,
        reason,
      });
      expect(result.xp).toBe(expected);
    }
  });

  it("accepts explicit XP and negative penalties", async () => {
    const custom = await awardMod.award({
      module: "learning",
      sourceId: "session-1",
      reason: "learning.session",
      xp: 42,
    });
    expect(custom.xp).toBe(42);

    const penalty = await awardMod.award({
      module: "gym",
      sourceId: "quest-penalty",
      reason: "quest.penalty",
      xp: -100,
    });
    expect(penalty.xp).toBe(-100);
  });

  it("computes workout and learning XP helpers", () => {
    expect(awardMod.xpForWorkout(60, 0)).toBe(110);
    expect(awardMod.xpForWorkout(60, 5000)).toBe(135);
    expect(awardMod.xpForWorkout(60, 100_000)).toBe(260);
    expect(awardMod.xpForLearningMinutes(0)).toBe(0);
    expect(awardMod.xpForLearningMinutes(9)).toBe(3);
    expect(awardMod.xpForLearningMinutes(10)).toBe(3);
    expect(awardMod.xpForLearningMinutes(30)).toBe(10);
  });

  it("writes only one event when award() is called concurrently", async () => {
    const results = await Promise.all([
      awardMod.award({ module: "gym", sourceId: "race-1", reason: "pr.new" }),
      awardMod.award({ module: "gym", sourceId: "race-1", reason: "pr.new" }),
      awardMod.award({ module: "gym", sourceId: "race-1", reason: "pr.new" }),
    ]);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    const rows = dbMod.db
      .select()
      .from(schemaMod.xpEvents)
      .all()
      .filter(
        (row) =>
          row.module === "gym" && row.sourceId === "race-1" && row.reason === "pr.new",
      );
    expect(rows).toHaveLength(1);
  });

  it("generates today's quest and weekly dungeons once under concurrent calls", async () => {
    const { generateDailyQuest, generateWeeklyDungeons } = await import("../quests");
    const date = "2030-01-01";
    const quests = await Promise.all([
      generateDailyQuest(date),
      generateDailyQuest(date),
      generateDailyQuest(date),
    ]);
    expect(new Set(quests.map((quest) => quest.id)).size).toBe(1);
    const dailyRows = dbMod.db
      .select()
      .from(schemaMod.quests)
      .all()
      .filter((quest) => quest.date === date && quest.kind === "daily");
    expect(dailyRows).toHaveLength(1);

    const dungeons = await Promise.all([
      generateWeeklyDungeons(date),
      generateWeeklyDungeons(date),
    ]);
    expect(dungeons[0]).toHaveLength(2);
    expect(dungeons[1]).toHaveLength(2);
    const weekRows = dbMod.db
      .select()
      .from(schemaMod.quests)
      .all()
      .filter((quest) => quest.kind === "dungeon" && quest.date === "2029-12-31");
    expect(weekRows).toHaveLength(2);
  });

  it("derives player level, rank and total XP from events", async () => {
    const allRows = dbMod.db.select().from(schemaMod.xpEvents).all();
    const gymRows = allRows.filter((row) => row.module === "gym");
    const gymTotal = gymRows.reduce((sum, row) => sum + row.xp, 0);
    const allTotal = allRows.reduce((sum, row) => sum + row.xp, 0);

    const gymPlayer = await playerMod.getPlayer("gym");
    const expected = curveMod.levelProgress(gymTotal);
    expect(gymPlayer.xpTotal).toBe(gymTotal);
    expect(gymPlayer.level).toBe(expected.level);
    expect(gymPlayer.rank).toBe(expected.rank);
    expect(gymPlayer.xpNext).toBe(expected.xpNext);

    const overall = await playerMod.getPlayer();
    expect(overall.xpTotal).toBe(allTotal);
  });
});
