import { describe, expect, it } from "vitest";
import {
  computeStreaks,
  computeTrackerStreaks,
  currentTargetPeriod,
  isBadmintonTracker,
  streakUnitFor,
  streakUnitLabel,
  trackerKindLabel,
  trackerPeriodLabel,
  weeklyTarget,
} from "./trackers";

describe("computeStreaks (tracker day streaks)", () => {
  it("counts consecutive days and keeps today pending", () => {
    expect(computeStreaks(["2026-12-18", "2026-12-19"], "2026-12-20")).toEqual({
      current: 2,
      best: 2,
    });
    expect(computeStreaks(["2026-12-18", "2026-12-19", "2026-12-20"], "2026-12-20")).toEqual({
      current: 3,
      best: 3,
    });
  });

  it("handles month and year boundaries for day streaks", () => {
    expect(computeStreaks(["2026-12-30", "2026-12-31", "2027-01-01"], "2027-01-01")).toEqual({
      current: 3,
      best: 3,
    });
    expect(computeStreaks(["2028-02-28", "2028-02-29", "2028-03-01"], "2028-03-01")).toEqual({
      current: 3,
      best: 3,
    });
  });

  it("remembers the best streak after a gap", () => {
    expect(
      computeStreaks(
        ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-19"],
        "2026-12-20",
      ),
    ).toEqual({ current: 1, best: 4 });
  });
});

describe("computeTrackerStreaks", () => {
  it("uses day streaks for untargeted and daily trackers", () => {
    const tracker = { targetValue: 20, targetPeriod: "day" as const };
    expect(streakUnitFor(tracker)).toBe("day");
    expect(
      computeTrackerStreaks(
        [
          { date: "2026-12-19", value: 20 },
          { date: "2026-12-20", value: 10 },
        ],
        tracker,
        "2026-12-20",
      ),
    ).toEqual({ current: 2, best: 2, unit: "day" });
  });

  it("counts weekly streaks across ISO week boundaries and the year boundary", () => {
    const tracker = { targetValue: 60, targetPeriod: "week" as const };
    expect(streakUnitFor(tracker)).toBe("week");
    const logs = [
      { date: "2026-12-16", value: 20 }, // week of 2026-12-14 -> 20, not met
      { date: "2026-12-22", value: 40 },
      { date: "2026-12-23", value: 20 }, // week of 2026-12-21 -> 60 met
      { date: "2026-12-30", value: 35 },
      { date: "2027-01-01", value: 25 }, // week of 2026-12-28 -> 60 met across year
      { date: "2027-01-05", value: 60 }, // week of 2027-01-04 -> 60 met
    ];
    expect(computeTrackerStreaks(logs, tracker, "2027-01-06")).toEqual({
      current: 3,
      best: 3,
      unit: "week",
    });
    // The prior week (2026-12-14) only had 20 < 60, so the streak stops at 3.
    expect(computeTrackerStreaks(logs, tracker, "2027-01-12")).toEqual({
      current: 3,
      best: 3,
      unit: "week",
    });
  });

  it("stays alive when this week is pending and breaks after a missed week", () => {
    const tracker = { targetValue: 60, targetPeriod: "week" as const };
    const logs = [
      { date: "2026-12-08", value: 60 },
      { date: "2026-12-15", value: 60 },
    ];
    expect(computeTrackerStreaks(logs, tracker, "2026-12-17")).toEqual({
      current: 2,
      best: 2,
      unit: "week",
    });
    // Two weeks later (week of Dec 28) the streak has reset but best remains.
    expect(computeTrackerStreaks(logs, tracker, "2026-12-30")).toEqual({
      current: 0,
      best: 2,
      unit: "week",
    });
  });

  it("counts monthly streaks when monthly targets are met", () => {
    const tracker = { targetValue: 10, targetPeriod: "month" as const };
    expect(streakUnitFor(tracker)).toBe("month");
    const logs = [
      { date: "2026-10-10", value: 10 },
      { date: "2026-11-15", value: 5 },
      { date: "2026-11-20", value: 5 },
      { date: "2026-12-01", value: 10 },
    ];
    expect(computeTrackerStreaks(logs, tracker, "2026-12-20")).toEqual({
      current: 3,
      best: 3,
      unit: "month",
    });
  });

  it("ignores zero logs when computing streaks", () => {
    const tracker = { targetValue: 1, targetPeriod: "day" as const };
    expect(
      computeTrackerStreaks(
        [
          { date: "2026-12-19", value: 0 },
          { date: "2026-12-20", value: 1 },
        ],
        tracker,
        "2026-12-20",
      ),
    ).toEqual({ current: 1, best: 1, unit: "day" });
  });
});

describe("tracker target helpers", () => {
  it("converts targets to weekly equivalents", () => {
    expect(weeklyTarget({ targetValue: 10, targetPeriod: "day" }, "2026-12-20")).toBe(70);
    expect(weeklyTarget({ targetValue: 30, targetPeriod: "week" }, "2026-12-20")).toBe(30);
    expect(weeklyTarget({ targetValue: null, targetPeriod: "day" }, "2026-12-20")).toBeNull();
    expect(weeklyTarget({ targetValue: 0, targetPeriod: "week" }, "2026-12-20")).toBeNull();
    expect(weeklyTarget({ targetValue: 310, targetPeriod: "month" }, "2026-12-20")).toBeCloseTo(
      70,
      5,
    );
    expect(weeklyTarget({ targetValue: 290, targetPeriod: "month" }, "2028-02-10")).toBeCloseTo(
      70,
      5,
    );
  });

  it("returns the current target period starting Monday for weeks", () => {
    expect(currentTargetPeriod({ targetPeriod: "day" }, "2026-12-20")).toEqual({
      start: "2026-12-20",
      end: "2026-12-20",
      label: "today",
    });
    expect(currentTargetPeriod({ targetPeriod: "week" }, "2027-01-01")).toEqual({
      start: "2026-12-28",
      end: "2027-01-03",
      label: "this week",
    });
    expect(currentTargetPeriod({ targetPeriod: "month" }, "2028-02-10")).toEqual({
      start: "2028-02-01",
      end: "2028-02-29",
      label: "this month",
    });
  });

  it("formats labels and detects badminton", () => {
    expect(trackerKindLabel("bool")).toBe("Done");
    expect(trackerKindLabel("count")).toBe("Count");
    expect(trackerKindLabel("duration")).toBe("Duration");
    expect(trackerKindLabel("number")).toBe("Number");
    expect(trackerPeriodLabel("day")).toBe("day");
    expect(trackerPeriodLabel("week")).toBe("week");
    expect(trackerPeriodLabel("month")).toBe("month");
    expect(streakUnitLabel("day", 1)).toBe("1 day");
    expect(streakUnitLabel("week", 2)).toBe("2 weeks");
    expect(isBadmintonTracker({ name: "Badminton" })).toBe(true);
    expect(isBadmintonTracker({ name: "Reading" })).toBe(false);
  });
});
