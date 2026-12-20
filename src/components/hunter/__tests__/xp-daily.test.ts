import { describe, expect, it } from "vitest";
import { aggregateXpByDay, mergeDailyXpPoints } from "../xp-daily";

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
