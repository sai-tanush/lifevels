import { describe, expect, it } from "vitest";
import { computeStreak, computeWeekStreak } from "../streak";

describe("computeStreak", () => {
  const today = "2026-12-20";

  it("returns zero for no activity", () => {
    expect(computeStreak([], today)).toEqual({
      current: 0,
      best: 0,
      last: null,
      activeToday: false,
    });
  });

  it("counts a run ending today", () => {
    const info = computeStreak(["2026-12-18", "2026-12-19", "2026-12-20"], today);
    expect(info.current).toBe(3);
    expect(info.best).toBe(3);
    expect(info.activeToday).toBe(true);
    expect(info.last).toBe(today);
  });

  it("keeps the streak alive while today is still pending", () => {
    const info = computeStreak(["2026-12-18", "2026-12-19"], today);
    expect(info.current).toBe(2);
    expect(info.best).toBe(2);
    expect(info.activeToday).toBe(false);
    expect(info.last).toBe("2026-12-19");
  });

  it("breaks the current streak after a full missed day but remembers the best", () => {
    const info = computeStreak(
      ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-19"],
      today,
    );
    expect(info.current).toBe(1);
    expect(info.best).toBe(4);
    expect(info.last).toBe("2026-12-19");
  });

  it("is zero current when the last activity is older than yesterday", () => {
    const info = computeStreak(["2026-12-10", "2026-12-11"], today);
    expect(info.current).toBe(0);
    expect(info.best).toBe(2);
  });

  it("ignores duplicates, invalid dates and order", () => {
    const info = computeStreak(
      ["2026-12-19", "bad", "2026-12-20", "2026-12-19", "2026-02-30"],
      today,
    );
    expect(info.current).toBe(2);
    expect(info.best).toBe(2);
  });

  it("handles month and year boundaries", () => {
    const info = computeStreak(["2026-12-31", "2027-01-01"], "2027-01-01");
    expect(info.current).toBe(2);
    expect(info.last).toBe("2027-01-01");
  });
});

describe("computeWeekStreak", () => {
  const thisWeek = "2026-12-14"; // Monday

  it("counts consecutive weeks ending with the current week", () => {
    expect(
      computeWeekStreak(["2026-11-30", "2026-12-07", "2026-12-14"], thisWeek),
    ).toBe(3);
  });

  it("stays alive if the current week has no cleared quest yet", () => {
    expect(computeWeekStreak(["2026-11-30", "2026-12-07"], thisWeek)).toBe(2);
  });

  it("resets after a missed week", () => {
    expect(computeWeekStreak(["2026-11-16", "2026-12-14"], thisWeek)).toBe(1);
    expect(computeWeekStreak(["2026-11-09"], thisWeek)).toBe(0);
  });
});
