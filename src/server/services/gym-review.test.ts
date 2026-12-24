import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let gymMod: typeof import("./gym");
let awardMod: typeof import("@/server/gamification/award");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-gym-review-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  gymMod = await import("./gym");
  awardMod = await import("@/server/gamification/award");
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

beforeEach(async () => {
  dbMod.db.delete(schemaMod.workoutSets).run();
  dbMod.db.delete(schemaMod.personalRecords).run();
  dbMod.db.delete(schemaMod.quests).run();
  dbMod.db.delete(schemaMod.achievements).run();
  dbMod.db.delete(schemaMod.xpEvents).run();
  dbMod.db.delete(schemaMod.workouts).run();
  dbMod.db.delete(schemaMod.exercises).run();
  dbMod.db
    .insert(schemaMod.exercises)
    .values([
      { name: "Push-ups", muscleGroup: "chest", stat: "STR" },
      { name: "Lift A", muscleGroup: "legs", stat: "STR" },
      { name: "Lift B", muscleGroup: "back", stat: "STR" },
      { name: "Lift C", muscleGroup: "shoulders", stat: "STR" },
    ])
    .run();
});

async function exerciseId(name = "Push-ups"): Promise<string> {
  const rows = await gymMod.listExercises();
  const row = rows.find((exercise) => exercise.name === name);
  if (!row) throw new Error("missing exercise");
  return row.id;
}

async function gymXpTotal(): Promise<number> {
  const rows = await dbMod.db
    .select({ xp: schemaMod.xpEvents.xp })
    .from(schemaMod.xpEvents)
    .where(eq(schemaMod.xpEvents.module, "gym"));
  return rows.reduce((sum, row) => sum + row.xp, 0);
}

describe("implausible sets", () => {
  it("logs the set without XP or personal records, and finish awards nothing", async () => {
    const ex = await exerciseId();
    const workout = await gymMod.startWorkout({ type: "strength" });
    const result = await gymMod.addWorkoutSet({
      workoutId: workout.id,
      exerciseId: ex,
      reps: 200,
      weightKg: 400,
    });
    expect(result.countsForXp).toBe(false);
    expect(result.note).toBe("Logged. Too high to count for XP.");
    expect(result.xpGained).toBe(0);
    expect(result.prs).toEqual([]);

    const sets = await gymMod.getWorkoutSets(workout.id);
    expect(sets).toHaveLength(1);
    expect(sets[0]).toMatchObject({ reps: 200, weightKg: 400 });
    expect(dbMod.db.select().from(schemaMod.personalRecords).all()).toHaveLength(0);
    expect(await gymXpTotal()).toBe(0);

    const summary = await gymMod.finishWorkout({ workoutId: workout.id, durationMin: 30 });
    expect(summary.xpTotal).toBe(0);
    expect(summary.volumeKg).toBe(0);
    expect(await gymXpTotal()).toBe(0);
    const [recent] = await gymMod.getRecentWorkouts(1);
    expect(recent?.volumeKg).toBe(0);
  });

  it("does not overwrite an existing personal record", async () => {
    const ex = await exerciseId();
    const workout = await gymMod.startWorkout({ type: "strength" });
    const plausible = await gymMod.addWorkoutSet({
      workoutId: workout.id,
      exerciseId: ex,
      reps: 10,
      weightKg: 100,
    });
    expect(plausible.countsForXp).toBe(true);
    expect(plausible.xpGained).toBe(300);

    const implausible = await gymMod.addWorkoutSet({
      workoutId: workout.id,
      exerciseId: ex,
      reps: 200,
      weightKg: 400,
    });
    expect(implausible.countsForXp).toBe(false);
    expect(implausible.prs).toEqual([]);
    expect(implausible.xpGained).toBe(0);

    const prs = dbMod.db.select().from(schemaMod.personalRecords).all();
    const byMetric = Object.fromEntries(prs.map((pr) => [pr.metric, pr.value]));
    expect(byMetric.reps).toBe(10);
    expect(byMetric.weight).toBe(100);
    expect(byMetric.one_rm).toBeCloseTo(133.3, 1);
  });
});

describe("implausible volume", () => {
  it("does not count toward volume achievements", async () => {
    const ex = await exerciseId();
    const workout = await gymMod.startWorkout({ type: "strength" });
    await gymMod.addWorkoutSet({
      workoutId: workout.id,
      exerciseId: ex,
      reps: 1000,
      weightKg: 400,
    });
    await gymMod.finishWorkout({ workoutId: workout.id, durationMin: 30 });
    const keys = dbMod.db
      .select({ key: schemaMod.achievements.key })
      .from(schemaMod.achievements)
      .all()
      .map((row) => row.key);
    expect(keys).toContain("first-blood");
    expect(keys).not.toContain("iron-mountain");
  });
});

describe("XP caps", () => {
  it("caps a single workout session at 400 XP", async () => {
    const ex = await exerciseId();
    const workout = await gymMod.startWorkout({ type: "strength" });
    const added = await gymMod.addWorkoutSet({
      workoutId: workout.id,
      exerciseId: ex,
      reps: 10,
      weightKg: 100,
    });
    expect(added.xpGained).toBe(300);

    const summary = await gymMod.finishWorkout({ workoutId: workout.id, durationMin: 60 });
    expect(summary.workoutXp).toBe(100);
    expect(summary.xpTotal).toBe(400);
    expect(await gymXpTotal()).toBe(400);
  });

  it("caps total gym XP per day at 1000 XP across sessions", async () => {
    const firstEx = await exerciseId("Lift A");
    const first = await gymMod.startWorkout({ type: "strength" });
    expect(
      (
        await gymMod.addWorkoutSet({
          workoutId: first.id,
          exerciseId: firstEx,
          reps: 10,
          weightKg: 100,
        })
      ).xpGained,
    ).toBe(300);
    expect((await gymMod.finishWorkout({ workoutId: first.id, durationMin: 60 })).xpTotal).toBe(
      400,
    );
    expect(await gymXpTotal()).toBe(400);

    const secondEx = await exerciseId("Lift B");
    const second = await gymMod.startWorkout({ type: "strength" });
    expect(
      (
        await gymMod.addWorkoutSet({
          workoutId: second.id,
          exerciseId: secondEx,
          reps: 11,
          weightKg: 110,
        })
      ).xpGained,
    ).toBe(300);
    expect((await gymMod.finishWorkout({ workoutId: second.id, durationMin: 60 })).xpTotal).toBe(
      400,
    );
    expect(await gymXpTotal()).toBe(800);

    const thirdEx = await exerciseId("Lift C");
    const third = await gymMod.startWorkout({ type: "strength" });
    const thirdAdded = await gymMod.addWorkoutSet({
      workoutId: third.id,
      exerciseId: thirdEx,
      reps: 12,
      weightKg: 120,
    });
    expect(thirdAdded.xpGained).toBe(200);
    const thirdSummary = await gymMod.finishWorkout({
      workoutId: third.id,
      durationMin: 60,
    });
    expect(thirdSummary.workoutXp).toBe(0);
    expect(thirdSummary.xpTotal).toBe(200);
    expect(await gymXpTotal()).toBe(1000);

    const late = await awardMod.award({
      module: "gym",
      sourceId: "late-award",
      reason: "pr.new",
    });
    expect(late.xp).toBe(0);
    expect(await gymXpTotal()).toBe(1000);
  });
});

describe("cap atomicity and replays", () => {
  it("does not double-award when a set is removed and re-added", async () => {
    const ex = await exerciseId();
    const workout = await gymMod.startWorkout({ type: "strength" });
    const first = await gymMod.addWorkoutSet({
      workoutId: workout.id,
      exerciseId: ex,
      reps: 10,
      weightKg: 100,
    });
    expect(first.xpGained).toBe(300);
    await gymMod.removeWorkoutSet(first.setId);
    const again = await gymMod.addWorkoutSet({
      workoutId: workout.id,
      exerciseId: ex,
      reps: 12,
      weightKg: 100,
    });
    expect(again.countsForXp).toBe(true);
    expect(again.xpGained).toBe(0);
    expect(await gymXpTotal()).toBe(300);
  });

  it("caps concurrent awards at 400 XP per session", async () => {
    const workout = await gymMod.startWorkout({ type: "strength" });
    const results = await Promise.all(
      Array.from({ length: 6 }, (_, index) =>
        awardMod.award({
          module: "gym",
          sourceId: `session-race-${index}`,
          reason: "pr.new",
          xp: 150,
          sessionStart: workout.createdAt,
        }),
      ),
    );
    expect(await gymXpTotal()).toBe(400);
    expect(results.reduce((sum, result) => sum + result.xp, 0)).toBe(400);
  });

  it("caps concurrent awards at 1000 XP per day", async () => {
    const results = await Promise.all(
      Array.from({ length: 8 }, (_, index) =>
        awardMod.award({
          module: "gym",
          sourceId: `daily-race-${index}`,
          reason: "pr.new",
          xp: 300,
        }),
      ),
    );
    expect(await gymXpTotal()).toBe(1000);
    expect(results.reduce((sum, result) => sum + result.xp, 0)).toBe(1000);
  });
});
