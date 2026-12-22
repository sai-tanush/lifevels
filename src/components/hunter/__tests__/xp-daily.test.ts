import { describe, expect, it } from "vitest";
import { addDays } from "@/lib/dates";
import { aggregateXpByDay, aggregateXpByWeek, mergeDailyXpPoints } from "../xp-daily";

/** Instant for a wall-clock time in Asia/Kolkata (UTC+05:30). */
function ist(isoLocal: string): Date {
  return new Date(`${isoLocal}+05:30`);
}

describe("aggregateXpByDay", () => {
  it("sums multiple events on the same Asia/Kolkata calendar day", () => {
    const day = aggregateXpByDay([
      { ts: ist("2026-12-20T07:15:00"), xp: 50 },
      { ts: ist("2026-12-20T18:40:00"), xp: 100 },
      { ts: ist("2026-12-20T23:59:59"), xp: 25 },
    ]);
    expect(day).toEqual([{ date: "2026-12-20", xp: 175 }]);
  });

  it("splits events across IST midnight, not UTC midnight", () => {
    // 00:10 IST is still the previous day in UTC (18:40 UTC), but belongs to the 21st in IST.
    const rows = aggregateXpByDay([
      { ts: ist("2026-12-20T23:50:00"), xp: 40 },
      { ts: ist("2026-12-21T00:10:00"), xp: 60 },
    ]);
    expect(rows).toEqual([
      { date: "2026-12-20", xp: 40 },
      { date: "2026-12-21", xp: 60 },
    ]);
  });

  it("returns one sorted point per calendar day", () => {
    const rows = aggregateXpByDay([
      { ts: ist("2026-12-22T09:00:00"), xp: 10 },
      { ts: ist("2026-12-20T09:00:00"), xp: 20 },
      { ts: ist("2026-12-20T10:00:00"), xp: 30 },
      { ts: ist("2026-12-21T09:00:00"), xp: 40 },
    ]);
    expect(rows).toEqual([
      { date: "2026-12-20", xp: 50 },
      { date: "2026-12-21", xp: 40 },
      { date: "2026-12-22", xp: 10 },
    ]);
    expect(new Set(rows.map((row) => row.date)).size).toBe(rows.length);
  });

  it("drops future dates when throughDate is given and accepts epoch ms", () => {
    const rows = aggregateXpByDay(
      [
        { ts: ist("2026-12-20T12:00:00").getTime(), xp: 80 },
        { ts: ist("2026-12-21T12:00:00").getTime(), xp: 30 },
      ],
      { throughDate: "2026-12-20" },
    );
    expect(rows).toEqual([{ date: "2026-12-20", xp: 80 }]);
  });

  it("supports an explicit timezone", () => {
    const ts = new Date("2026-12-20T23:30:00Z");
    expect(aggregateXpByDay([{ ts, xp: 10 }], { timezone: "UTC" })).toEqual([
      { date: "2026-12-20", xp: 10 },
    ]);
    expect(aggregateXpByDay([{ ts, xp: 10 }])).toEqual([{ date: "2026-12-21", xp: 10 }]);
  });
});

describe("aggregateXpByWeek", () => {
  it("returns 12 zero-filled ISO weeks ending with the week containing today", () => {
    const points = aggregateXpByWeek([{ ts: ist("2026-12-21T10:00:00"), xp: 100 }], {
      today: "2026-12-21",
    });
    expect(points).toHaveLength(12);
    expect(points.map((point) => point.weekStart)).toEqual([
      "2026-10-05",
      "2026-10-12",
      "2026-10-19",
      "2026-10-26",
      "2026-11-02",
      "2026-11-09",
      "2026-11-16",
      "2026-11-23",
      "2026-11-30",
      "2026-12-07",
      "2026-12-14",
      "2026-12-21",
    ]);
    const last = points[11]!;
    expect(last.week).toBe(52);
    expect(last.label).toBe("W52");
    expect(last.weekEnd).toBe("2026-12-27");
    expect(last.xp).toBe(100);
    expect(points.slice(0, 11).every((point) => point.xp === 0)).toBe(true);
  });

  it("groups events by Monday–Sunday ISO weeks in Asia/Kolkata", () => {
    const points = aggregateXpByWeek(
      [
        // Sunday 20 Dec (previous week)
        { ts: ist("2026-12-20T23:50:00"), xp: 40 },
        // Monday 21 Dec 00:10 IST belongs to the next ISO week
        { ts: ist("2026-12-21T00:10:00"), xp: 60 },
        { ts: ist("2026-12-21T18:00:00"), xp: 25 },
      ],
      { today: "2026-12-21" },
    );
    expect(points[10]?.xp).toBe(40);
    expect(points[11]?.xp).toBe(85);
  });

  it("counts sessions per week and ignores future or out-of-window dates", () => {
    const points = aggregateXpByWeek([{ ts: ist("2026-12-21T10:00:00"), xp: 10 }], {
      today: "2026-12-21",
      sessionDates: [
        "2026-12-19",
        "2026-12-21",
        "2026-12-21",
        "2026-12-22",
        "2026-09-01",
      ],
    });
    expect(points[10]?.sessions).toBe(1);
    expect(points[11]?.sessions).toBe(2);
  });

  it("marks level-up weeks and carries prior history into running totals", () => {
    const points = aggregateXpByWeek(
      [
        // Before the 12-week window: 80 XP total, level 1.
        { ts: ist("2026-09-15T10:00:00"), xp: 80 },
        // First week in window: +30 -> 110 total, level 2.
        { ts: ist("2026-10-05T10:00:00"), xp: 30 },
        // Second week: no XP, stays level 2.
        // Third week: +400 -> 510 total, level 3 (100 + 283 = 383 to reach level 3).
        { ts: ist("2026-10-19T10:00:00"), xp: 400 },
      ],
      { today: "2026-12-21" },
    );
    expect(points[0]).toMatchObject({ xp: 30, total: 110, level: 2, levelUp: true, levelsGained: 1 });
    expect(points[1]).toMatchObject({ xp: 0, total: 110, level: 2, levelUp: false, levelsGained: 0 });
    expect(points[2]).toMatchObject({ xp: 400, total: 510, level: 3, levelUp: true, levelsGained: 1 });
    expect(points[2]?.weekStart).toBe("2026-10-19");
  });

  it("can return a shorter window and returns an empty series with no events", () => {
    const today = "2026-12-21";
    const points = aggregateXpByWeek(
      [{ ts: ist(`${today}T10:00:00`), xp: 10 }],
      { today, weeks: 4 },
    );
    expect(points).toHaveLength(4);
    expect(points[0]?.weekStart).toBe(addDays("2026-11-30", 0));
    expect(aggregateXpByWeek([], { today })).toEqual([]);
  });
});

describe("mergeDailyXpPoints", () => {
  it("collapses duplicate dates into a single chart point with summed XP", () => {
    const points = mergeDailyXpPoints([
      { date: "2026-12-20", xp: 40, total: 40, level: 1 },
      { date: "2026-12-21", xp: 60, total: 100, level: 2 },
      { date: "2026-12-20", xp: 15, total: 55, level: 1 },
    ]);
    expect(points.map((point) => point.date)).toEqual(["2026-12-20", "2026-12-21"]);
    expect(points[0]?.xp).toBe(55);
  });
});
