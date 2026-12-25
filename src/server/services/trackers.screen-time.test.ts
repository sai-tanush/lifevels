import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let schemaMod: typeof import("@/server/db/schema");
let trackersMod: typeof import("./trackers");
let awardMod: typeof import("@/server/gamification/award");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-trackers-screen-time-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  schemaMod = await import("@/server/db/schema");
  trackersMod = await import("./trackers");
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

describe("at_most helpers", () => {
  it("normalizes direction and detects screen-time trackers", () => {
    expect(trackersMod.normalizeTargetDirection(null)).toBe("at_least");
    expect(trackersMod.normalizeTargetDirection(undefined)).toBe("at_least");
    expect(trackersMod.normalizeTargetDirection("at_least")).toBe("at_least");
    expect(trackersMod.normalizeTargetDirection("at_most")).toBe("at_most");
    expect(trackersMod.isAtMostTracker({ targetDirection: "at_most" })).toBe(true);
    expect(trackersMod.isAtMostTracker({ targetDirection: null })).toBe(false);
    expect(
      trackersMod.isScreenTimeTracker({ targetDirection: "at_most", kind: "duration" }),
    ).toBe(true);
    expect(
      trackersMod.isScreenTimeTracker({ targetDirection: "at_most", kind: "count" }),
    ).toBe(true);
    expect(trackersMod.isScreenTimeTracker({ targetDirection: "at_most", kind: "bool" })).toBe(
      false,
    );
    expect(
      trackersMod.isScreenTimeTracker({ targetDirection: "at_least", kind: "duration" }),
    ).toBe(false);
  });

  it("checks targets with the right direction", () => {
    expect(trackersMod.isTargetMet(45, 45, "at_most")).toBe(true);
    expect(trackersMod.isTargetMet(46, 45, "at_most")).toBe(false);
    expect(trackersMod.isTargetMet(0, 45, "at_most")).toBe(true);
    expect(trackersMod.isTargetMet(45, 45, "at_least")).toBe(true);
    expect(trackersMod.isTargetMet(44, 45, "at_least")).toBe(false);
  });

  it("treats an unlogged past day as within an at_most limit", () => {
    expect(
      trackersMod.isTrackerDayMet({
        value: 30,
        target: 45,
        direction: "at_most",
        hasLog: true,
        date: "2026-12-20",
        today: "2026-12-20",
      }),
    ).toBe(true);
    expect(
      trackersMod.isTrackerDayMet({
        value: 50,
        target: 45,
        direction: "at_most",
        hasLog: true,
        date: "2026-12-20",
        today: "2026-12-20",
      }),
    ).toBe(false);
    expect(
      trackersMod.isTrackerDayMet({
        value: 0,
        target: 45,
        direction: "at_most",
        hasLog: false,
        date: "2026-12-19",
        today: "2026-12-20",
      }),
    ).toBe(true);
    expect(
      trackersMod.isTrackerDayMet({
        value: 0,
        target: 45,
        direction: "at_most",
        hasLog: false,
        date: "2026-12-20",
        today: "2026-12-20",
      }),
    ).toBe(false);
  });
});

describe("computeTrackerStreaks with at_most", () => {
  it("keeps a day streak across unlogged days and breaks on an over-limit day", () => {
    const tracker = {
      targetValue: 45,
      targetPeriod: "day" as const,
      targetDirection: "at_most" as const,
    };
    const logs = [
      { date: "2026-12-15", value: 10 },
      { date: "2026-12-17", value: 20 },
    ];
    expect(trackersMod.computeTrackerStreaks(logs, tracker, "2026-12-18")).toEqual({
      current: 3,
      best: 3,
      unit: "day",
    });
    expect(trackersMod.computeTrackerStreaks(logs, tracker, "2026-12-17")).toEqual({
      current: 3,
      best: 3,
      unit: "day",
    });
    const over = [...logs, { date: "2026-12-18", value: 60 }];
    expect(trackersMod.computeTrackerStreaks(over, tracker, "2026-12-18")).toEqual({
      current: 0,
      best: 3,
      unit: "day",
    });
  });

  it("keeps today pending when it has no log yet", () => {
    const tracker = {
      targetValue: 45,
      targetPeriod: "day" as const,
      targetDirection: "at_most" as const,
    };
    const logs = [
      { date: "2026-12-18", value: 20 },
      { date: "2026-12-19", value: 30 },
    ];
    expect(trackersMod.computeTrackerStreaks(logs, tracker, "2026-12-20")).toEqual({
      current: 2,
      best: 2,
      unit: "day",
    });
    const under = [...logs, { date: "2026-12-20", value: 45 }];
    expect(trackersMod.computeTrackerStreaks(under, tracker, "2026-12-20")).toEqual({
      current: 3,
      best: 3,
      unit: "day",
    });
  });

  it("honours weekly at_most limits", () => {
    const tracker = {
      targetValue: 300,
      targetPeriod: "week" as const,
      targetDirection: "at_most" as const,
    };
    const logs = [
      { date: "2026-12-15", value: 200 }, // week of 2026-12-14 -> 400 over
      { date: "2026-12-16", value: 200 },
      { date: "2026-12-22", value: 100 }, // week of 2026-12-21 -> 200 within
      { date: "2026-12-23", value: 100 },
    ];
    expect(trackersMod.computeTrackerStreaks(logs, tracker, "2026-12-24")).toEqual({
      current: 1,
      best: 1,
      unit: "week",
    });
  });
});

describe("awardScreenTimeDayXP", () => {
  it("awards focus XP once per day when every logged screen-time tracker is within limit", async () => {
    expect(awardMod.XP_RULES["focus.day_under_limit"]).toBe(15);

    const [youtube] = await dbMod.db
      .insert(schemaMod.trackers)
      .values({
        name: "Test YouTube",
        kind: "duration",
        unit: "min",
        targetValue: 60,
        targetPeriod: "day",
        targetDirection: "at_most",
      })
      .returning();
    const [instagram] = await dbMod.db
      .insert(schemaMod.trackers)
      .values({
        name: "Test Instagram",
        kind: "duration",
        unit: "min",
        targetValue: 45,
        targetPeriod: "day",
        targetDirection: "at_most",
      })
      .returning();

    await dbMod.db.insert(schemaMod.trackerLogs).values({
      trackerId: youtube.id,
      date: "2026-11-01",
      value: 30,
    });
    const first = await trackersMod.awardScreenTimeDayXP("2026-11-01");
    expect(first).toEqual({ awarded: true, xp: 15 });
    const second = await trackersMod.awardScreenTimeDayXP("2026-11-01");
    expect(second).toEqual({ awarded: false, xp: 15 });
    const events = dbMod.db
      .select()
      .from(schemaMod.xpEvents)
      .all()
      .filter(
        (row) =>
          row.reason === "focus.day_under_limit" &&
          row.sourceId === "2026-11-01" &&
          row.module === "hobbies",
      );
    expect(events).toHaveLength(1);
    expect(events[0]?.xp).toBe(15);

    await dbMod.db.insert(schemaMod.trackerLogs).values({
      trackerId: youtube.id,
      date: "2026-11-02",
      value: 75,
    });
    expect(await trackersMod.awardScreenTimeDayXP("2026-11-02")).toEqual({
      awarded: false,
      xp: 0,
    });

    await dbMod.db.insert(schemaMod.trackerLogs).values([
      { trackerId: youtube.id, date: "2026-11-03", value: 60 },
      { trackerId: instagram.id, date: "2026-11-03", value: 45 },
    ]);
    expect(await trackersMod.awardScreenTimeDayXP("2026-11-03")).toEqual({
      awarded: true,
      xp: 15,
    });

    await dbMod.db.insert(schemaMod.trackerLogs).values([
      { trackerId: youtube.id, date: "2026-11-04", value: 60 },
      { trackerId: instagram.id, date: "2026-11-04", value: 50 },
    ]);
    expect(await trackersMod.awardScreenTimeDayXP("2026-11-04")).toEqual({
      awarded: false,
      xp: 0,
    });

    expect(await trackersMod.awardScreenTimeDayXP("2026-11-05")).toEqual({
      awarded: false,
      xp: 0,
    });
  });
});
