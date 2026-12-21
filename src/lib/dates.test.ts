import { afterEach, describe, expect, it, vi } from "vitest";
import {
  addDays,
  addMonths,
  addMonthsToMonth,
  dayOfYear,
  daysInMonth,
  daysOfMonth,
  daysInYear,
  diffDays,
  endOfISOWeek,
  formatDate,
  formatDateWithWeekday,
  formatInTimeZone,
  formatMonth,
  formatWeekday,
  isLeapYear,
  isValidISODate,
  isoWeekNumber,
  isoWeekYear,
  monthPeriod,
  quarterOf,
  quarterPeriod,
  relativeDayLabel,
  startOfDayTimestamp,
  startOfISOWeek,
  toISODate,
  toISOMonth,
  todayISO,
  weekDays,
  weekPeriod,
  yearOf,
  yearPeriod,
  yearProgress,
} from "./dates";

afterEach(() => {
  vi.useRealTimers();
});

describe("IST day boundaries", () => {
  it("formats instants just before and after IST midnight", () => {
    const beforeMidnight = new Date("2026-12-20T23:59:00+05:30");
    const atMidnight = new Date("2026-12-21T00:00:00+05:30");
    expect(formatInTimeZone(beforeMidnight)).toBe("2026-12-20");
    expect(formatInTimeZone(atMidnight)).toBe("2026-12-21");
    expect(formatInTimeZone(beforeMidnight, "UTC")).toBe("2026-12-20");
    expect(formatInTimeZone(atMidnight, "UTC")).toBe("2026-12-20");
  });

  it("todayISO follows Asia/Kolkata, not UTC", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-20T23:59:00+05:30"));
    expect(todayISO()).toBe("2026-12-20");

    vi.setSystemTime(new Date("2026-12-21T00:00:00+05:30"));
    expect(todayISO()).toBe("2026-12-21");
    expect(todayISO("UTC")).toBe("2026-12-20");
  });

  it("returns the UTC timestamp for IST midnight", () => {
    // 2026-12-21 00:00 IST == 2026-12-20 18:30 UTC
    expect(startOfDayTimestamp("2026-12-21")).toBe(Date.parse("2026-12-20T18:30:00Z"));
    expect(startOfDayTimestamp("2026-12-21", "UTC")).toBe(Date.parse("2026-12-21T00:00:00Z"));
  });

  it("labels relative days around a boundary", () => {
    expect(relativeDayLabel("2026-12-21", "2026-12-21")).toBe("Today");
    expect(relativeDayLabel("2026-12-22", "2026-12-21")).toBe("Tomorrow");
    expect(relativeDayLabel("2026-12-20", "2026-12-21")).toBe("Yesterday");
    expect(relativeDayLabel("2026-12-25", "2026-12-21")).toBe("25 Dec 2026");
  });
});

describe("calendar arithmetic across boundaries", () => {
  it("walks across the year boundary Dec 31 → Jan 1", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2027-01-01", -1)).toBe("2026-12-31");
    expect(diffDays("2027-01-01", "2026-12-31")).toBe(1);
    expect(dayOfYear("2027-01-01")).toBe(1);
    expect(yearOf("2027-01-01")).toBe(2027);
  });

  it("handles leap day 2028-02-29", () => {
    expect(isLeapYear(2028)).toBe(true);
    expect(isLeapYear(2027)).toBe(false);
    expect(isLeapYear(2100)).toBe(false);
    expect(isLeapYear(2000)).toBe(true);
    expect(daysInYear(2028)).toBe(366);
    expect(daysInYear(2027)).toBe(365);
    expect(daysInMonth(2028, 2)).toBe(29);
    expect(daysInMonth(2027, 2)).toBe(28);
    expect(isValidISODate("2028-02-29")).toBe(true);
    expect(isValidISODate("2027-02-29")).toBe(false);
    expect(isValidISODate("2026-12-32")).toBe(false);
    expect(isValidISODate("2026-13-01")).toBe(false);
    expect(isValidISODate("2026-2-1")).toBe(false);
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
    expect(addDays("2028-02-29", 1)).toBe("2028-03-01");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-12-31", 2)).toBe("2029-02-28");
    expect(dayOfYear("2028-12-31")).toBe(366);
  });

  it("builds month and period helpers", () => {
    expect(monthPeriod(2028, 2)).toEqual({ start: "2028-02-01", end: "2028-02-29" });
    expect(quarterPeriod(2026, 4)).toEqual({ start: "2026-10-01", end: "2026-12-31" });
    expect(quarterPeriod(2028, 1)).toEqual({ start: "2028-01-01", end: "2028-03-31" });
    expect(yearPeriod(2028)).toEqual({ start: "2028-01-01", end: "2028-12-31" });
    expect(quarterOf("2026-12-31")).toBe(4);
    expect(quarterOf("2026-01-01")).toBe(1);
    expect(addMonthsToMonth("2026-12", 1)).toBe("2027-01");
    expect(addMonthsToMonth("2027-01", -1)).toBe("2026-12");
    expect(daysOfMonth("2028-02")).toHaveLength(29);
    expect(toISODate(new Date("2026-12-31T23:00:00Z"))).toBe("2026-12-31");
    expect(toISOMonth("2026-12-31")).toBe("2026-12");
  });

  it("computes year progress", () => {
    expect(yearProgress("2027-01-01")).toEqual({
      year: 2027,
      day: 1,
      days: 365,
      percent: 0.3,
      remainingDays: 364,
    });
    expect(yearProgress("2028-12-31")).toEqual({
      year: 2028,
      day: 366,
      days: 366,
      percent: 100,
      remainingDays: 0,
    });
  });
});

describe("ISO weeks (start Monday) and week 53", () => {
  it("starts weeks on Monday and ends on Sunday", () => {
    // 2027-01-01 is a Friday; its ISO week starts Monday 2026-12-28.
    expect(startOfISOWeek("2027-01-01")).toBe("2026-12-28");
    expect(endOfISOWeek("2027-01-01")).toBe("2027-01-03");
    expect(startOfISOWeek("2026-12-28")).toBe("2026-12-28");
    expect(startOfISOWeek("2027-01-03")).toBe("2026-12-28");
    expect(startOfISOWeek("2027-01-04")).toBe("2027-01-04");
    expect(weekPeriod("2026-12-31")).toEqual({ start: "2026-12-28", end: "2027-01-03" });
    expect(weekDays("2027-01-01")).toEqual([
      "2026-12-28",
      "2026-12-29",
      "2026-12-30",
      "2026-12-31",
      "2027-01-01",
      "2027-01-02",
      "2027-01-03",
    ]);
  });

  it("computes ISO week 53 and week-numbering years across Jan 1", () => {
    // 2026 starts on a Thursday, so it has 53 ISO weeks.
    expect(isoWeekNumber("2026-12-28")).toBe(53);
    expect(isoWeekNumber("2026-12-31")).toBe(53);
    expect(isoWeekNumber("2027-01-01")).toBe(53);
    expect(isoWeekNumber("2027-01-03")).toBe(53);
    expect(isoWeekYear("2026-12-31")).toBe(2026);
    expect(isoWeekYear("2027-01-01")).toBe(2026);
    expect(isoWeekNumber("2027-01-04")).toBe(1);
    expect(isoWeekYear("2027-01-04")).toBe(2027);
  });
});

describe("date formatting", () => {
  it("formats dates with Indian English labels", () => {
    expect(formatDate("2026-12-20")).toBe("20 Dec 2026");
    expect(formatDate("2026-12-20", "long")).toBe("20 December 2026");
    expect(formatWeekday("2026-12-20", "short")).toBe("Sun");
    expect(formatWeekday("2026-12-20")).toBe("Sunday");
    expect(formatDateWithWeekday("2026-12-20")).toBe("Sun, 20 Dec 2026");
    expect(formatMonth("2026-12")).toBe("December 2026");
    expect(formatMonth("2026-12", "short")).toBe("Dec 2026");
  });
});
