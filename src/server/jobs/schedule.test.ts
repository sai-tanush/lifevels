import { describe, expect, it } from "vitest";
import {
  localDateInZone,
  localTargetDue,
  localTimeHM,
  parseLocalTime,
  safeTimeZone,
  zonedDateTimeToUtc,
} from "./schedule";

describe("local target scheduling", () => {
  it("parses and validates HH:mm values", () => {
    expect(parseLocalTime("00:05")).toEqual({ hour: 0, minute: 5 });
    expect(parseLocalTime("23:59")).toEqual({ hour: 23, minute: 59 });
    expect(parseLocalTime("24:00")).toBeNull();
    expect(parseLocalTime("7:5")).toBeNull();
    expect(parseLocalTime("banana")).toBeNull();
  });

  it("falls back to a safe timezone when invalid", () => {
    expect(safeTimeZone("Asia/Kolkata")).toBe("Asia/Kolkata");
    expect(safeTimeZone("Not/AZone")).toBe("Asia/Kolkata");
    expect(safeTimeZone("")).toBe("Asia/Kolkata");
  });

  it("converts a wall-clock time to UTC in the given timezone", () => {
    expect(
      zonedDateTimeToUtc("2026-12-21", { hour: 0, minute: 5 }, "Asia/Kolkata").toISOString(),
    ).toBe("2026-12-20T18:35:00.000Z");
    expect(
      zonedDateTimeToUtc("2026-12-21", { hour: 0, minute: 5 }, "America/New_York").toISOString(),
    ).toBe("2026-12-21T05:05:00.000Z");
  });

  it("runs only the user whose local 00:05 just passed", () => {
    const kolkataMidnight = new Date("2026-12-21T00:10:00+05:30");
    expect(
      localTargetDue(kolkataMidnight, "Asia/Kolkata", { hour: 0, minute: 5 })?.date,
    ).toBe("2026-12-21");
    expect(
      localTargetDue(kolkataMidnight, "America/New_York", { hour: 0, minute: 5 }),
    ).toBeNull();

    const newYorkMidnight = new Date("2026-12-21T00:10:00-05:00");
    expect(
      localTargetDue(newYorkMidnight, "America/New_York", { hour: 0, minute: 5 })?.date,
    ).toBe("2026-12-21");
    expect(localTargetDue(newYorkMidnight, "Asia/Kolkata", { hour: 0, minute: 5 })).toBeNull();
  });

  it("runs quest-resolve just after local midnight for the previous date", () => {
    const justAfterMidnight = new Date("2026-12-21T00:05:00+05:30");
    expect(
      localTargetDue(justAfterMidnight, "Asia/Kolkata", { hour: 23, minute: 59 })?.date,
    ).toBe("2026-12-20");

    const sameDay = new Date("2026-12-20T23:59:30+05:30");
    expect(localTargetDue(sameDay, "Asia/Kolkata", { hour: 23, minute: 59 })?.date).toBe(
      "2026-12-20",
    );
  });

  it("stays due for 10-minute triggers throughout the hour window", () => {
    const target = { hour: 0, minute: 5 };
    for (const time of ["00:05", "00:15", "00:35", "00:55"]) {
      expect(localTargetDue(new Date(`2026-12-21T${time}:00+05:30`), "Asia/Kolkata", target)?.date).toBe(
        "2026-12-21",
      );
    }
    expect(
      localTargetDue(new Date("2026-12-21T01:05:00+05:30"), "Asia/Kolkata", target),
    ).toBeNull();
  });

  it("does not run long after the target or before it", () => {
    const tooLate = new Date("2026-12-21T01:06:00+05:30");
    expect(localTargetDue(tooLate, "Asia/Kolkata", { hour: 0, minute: 5 })).toBeNull();
    const before = new Date("2026-12-21T00:04:00+05:30");
    expect(localTargetDue(before, "Asia/Kolkata", { hour: 0, minute: 5 })).toBeNull();
  });

  it("formats local time and date in the user's timezone", () => {
    const instant = new Date("2026-12-21T04:00:00Z");
    expect(localTimeHM(instant, "Asia/Kolkata")).toBe("09:30");
    expect(localTimeHM(instant, "America/New_York")).toBe("23:00");
    expect(localDateInZone(instant, "Asia/Kolkata")).toBe("2026-12-21");
    expect(localDateInZone(instant, "America/New_York")).toBe("2026-12-20");
  });
});
