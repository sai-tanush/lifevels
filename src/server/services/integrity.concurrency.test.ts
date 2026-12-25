import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { and, eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let financeMod: typeof import("./finance");
let gymMod: typeof import("./gym");
let questsMod: typeof import("@/server/gamification/quests");
let playerMod: typeof import("@/server/gamification/player");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-integrity-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  financeMod = await import("./finance");
  gymMod = await import("./gym");
  questsMod = await import("@/server/gamification/quests");
  playerMod = await import("@/server/gamification/player");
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

describe("concurrent writes", () => {
  it("10 parallel createTransaction calls produce 10 rows and correct totals", async () => {
    const month = "2031-05";
    const date = `${month}-10`;
    const amounts = [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000];

    const created = await Promise.all(
      amounts.map((amountPaise, index) =>
        financeMod.createTransaction({
          date,
          amountPaise,
          type: "expense",
          categoryId: null,
          account: "UPI",
          note: `parallel-${index}`,
        }),
      ),
    );

    expect(created).toHaveLength(10);
    expect(new Set(created.map((row) => row.id)).size).toBe(10);

    const rows = await dbMod.db
      .select()
      .from(schemaMod.transactions)
      .where(eq(schemaMod.transactions.date, date));
    expect(rows).toHaveLength(10);
    expect(rows.reduce((sum, row) => sum + row.amountPaise, 0)).toBe(5500);

    const summary = await financeMod.getMonthSummary(month);
    expect(summary).toMatchObject({
      month,
      income: 0,
      expense: 5500,
      net: -5500,
      txCount: 10,
    });
  });

  it("5 parallel finishes of the same workout award XP once", async () => {
    const before = await playerMod.getTotalXp("gym");
    const workout = await gymMod.startWorkout({ type: "strength" });

    const results = await Promise.allSettled(
      Array.from({ length: 5 }, () =>
        gymMod.finishWorkout({ workoutId: workout.id, durationMin: 1 }),
      ),
    );
    expect(results.some((result) => result.status === "fulfilled")).toBe(true);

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
    // 50 base + 1 minute, awarded once.
    expect(events[0].xp).toBe(51);

    const after = await playerMod.getTotalXp("gym");
    expect(after - before).toBe(51);
    const player = await playerMod.getPlayer("gym");
    expect(Number.isFinite(player.level)).toBe(true);
    expect(player.level).toBeGreaterThanOrEqual(1);
  });

  it("3 parallel generateDailyQuest calls produce exactly one quest", async () => {
    const date = "2031-02-03";
    const firstCount = await dbMod.db
      .select({ total: sql<number>`count(*)` })
      .from(schemaMod.quests)
      .where(and(eq(schemaMod.quests.date, date), eq(schemaMod.quests.kind, "daily")))
      .then((rows) => Number(rows[0]?.total ?? 0));
    expect(firstCount).toBe(0);

    const quests = await Promise.all([
      questsMod.generateDailyQuest(date),
      questsMod.generateDailyQuest(date),
      questsMod.generateDailyQuest(date),
    ]);
    expect(new Set(quests.map((quest) => quest.id)).size).toBe(1);

    const rows = await dbMod.db
      .select()
      .from(schemaMod.quests)
      .where(and(eq(schemaMod.quests.date, date), eq(schemaMod.quests.kind, "daily")));
    expect(rows).toHaveLength(1);
    expect(rows[0].id).toBe(quests[0].id);
  });
});
