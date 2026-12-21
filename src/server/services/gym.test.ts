import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let gymMod: typeof import("./gym");
let gamificationMod: typeof import("@/server/gamification");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvel-gym-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  gymMod = await import("./gym");
  gamificationMod = await import("@/server/gamification");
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

async function gymXpTotal(): Promise<number> {
  const rows = await dbMod.db
    .select({ xp: schemaMod.xpEvents.xp })
    .from(schemaMod.xpEvents)
    .where(eq(schemaMod.xpEvents.module, "gym"));
  return rows.reduce((sum, row) => sum + row.xp, 0);
}

describe("gym XP and level-up boundaries", () => {
  it("levels up exactly at the 100 XP threshold", async () => {
    await dbMod.db.insert(schemaMod.xpEvents).values({
      module: "gym",
      sourceId: "threshold-seed",
      reason: "seed",
      xp: 49,
    });
    const workout = await gymMod.startWorkout({ type: "strength" });
    // Workout XP = 50 base + 1 minute = 51; 49 + 51 = exactly 100.
    const summary = await gymMod.finishWorkout({
      workoutId: workout.id,
      durationMin: 1,
    });
    expect(summary.workoutXp).toBe(51);
    expect(summary.xpTotal).toBe(51);
    expect(summary.levelBefore).toBe(1);
    expect(summary.levelAfter).toBe(2);
    expect(summary.rankBefore).toBe("E");
    expect(summary.rankAfter).toBe("E");
    expect(await gymXpTotal()).toBe(100);
  });

  it("awards XP once when a workout finish is submitted twice", async () => {
    const workout = await gymMod.startWorkout({ type: "strength" });
    const before = await gymXpTotal();

    const first = await gymMod.finishWorkout({ workoutId: workout.id, durationMin: 1 });
    expect(first.workoutXp).toBe(51);
    expect(await gymXpTotal()).toBe(before + 51);

    await expect(
      gymMod.finishWorkout({ workoutId: workout.id, durationMin: 1 }),
    ).rejects.toThrow(/already finished/i);

    expect(await gymXpTotal()).toBe(before + 51);
    const events = await dbMod.db
      .select()
      .from(schemaMod.xpEvents)
      .where(
        and(
          eq(schemaMod.xpEvents.module, "gym"),
          eq(schemaMod.xpEvents.sourceId, workout.id),
          eq(schemaMod.xpEvents.reason, "workout.finish"),
        ),
      );
    expect(events).toHaveLength(1);
    expect(events[0].xp).toBe(51);
  });

  it("keeps XP idempotent when two finish calls race", async () => {
    const workout = await gymMod.startWorkout({ type: "strength" });
    const before = await gymXpTotal();
    await Promise.all([
      gymMod.finishWorkout({ workoutId: workout.id, durationMin: 1 }),
      gymMod.finishWorkout({ workoutId: workout.id, durationMin: 1 }),
    ]);
    // The finish event is unique per workout, so XP is banked only once.
    expect(await gymXpTotal()).toBe(before + 51);
    const events = await dbMod.db
      .select()
      .from(schemaMod.xpEvents)
      .where(
        and(
          eq(schemaMod.xpEvents.module, "gym"),
          eq(schemaMod.xpEvents.sourceId, workout.id),
          eq(schemaMod.xpEvents.reason, "workout.finish"),
        ),
      );
    expect(events).toHaveLength(1);
  });
});

describe("quest generation idempotency", () => {
  it("creates one daily quest and two dungeons when the gym is opened twice", async () => {
    const date = "2030-01-02"; // Wednesday; ISO week starts Monday 2029-12-31.
    const first = await gamificationMod.ensureGymSystem(date);
    expect(first.dailyCreated).toBe(true);
    expect(first.dungeonsCreated).toBe(true);

    const dailyRows = await dbMod.db
      .select()
      .from(schemaMod.quests)
      .where(and(eq(schemaMod.quests.date, date), eq(schemaMod.quests.kind, "daily")));
    expect(dailyRows).toHaveLength(1);

    const dungeonRows = await dbMod.db
      .select()
      .from(schemaMod.quests)
      .where(
        and(
          eq(schemaMod.quests.date, "2029-12-31"),
          eq(schemaMod.quests.kind, "dungeon"),
        ),
      );
    expect(dungeonRows).toHaveLength(2);

    const xpBefore = await gymXpTotal();
    const second = await gamificationMod.ensureGymSystem(date);
    expect(second.dailyCreated).toBe(false);
    expect(second.dungeonsCreated).toBe(false);

    const dailyRowsAfter = await dbMod.db
      .select()
      .from(schemaMod.quests)
      .where(and(eq(schemaMod.quests.date, date), eq(schemaMod.quests.kind, "daily")));
    expect(dailyRowsAfter).toHaveLength(1);
    expect(dailyRowsAfter[0].id).toBe(dailyRows[0].id);

    const dungeonRowsAfter = await dbMod.db
      .select()
      .from(schemaMod.quests)
      .where(
        and(
          eq(schemaMod.quests.date, "2029-12-31"),
          eq(schemaMod.quests.kind, "dungeon"),
        ),
      );
    expect(dungeonRowsAfter).toHaveLength(2);
    expect(await gymXpTotal()).toBe(xpBefore);

    const view = await gamificationMod.getDailyQuest(date);
    expect(view?.quest.id).toBe(dailyRows[0].id);
    expect(view?.quest.requirements.length).toBeGreaterThan(0);
  });
});
