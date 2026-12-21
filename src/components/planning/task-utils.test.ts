import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatRecurrence,
  nextOccurrenceDate,
  parseRecurrence,
  recurrenceFormState,
  serializeRecurrence,
} from "./task-utils";

afterEach(() => {
  vi.useRealTimers();
});

function freeze(date: string) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(`${date}T06:00:00Z`));
}

describe("task recurrence parsing and formatting", () => {
  it("parses the supported rule shapes", () => {
    expect(parseRecurrence("daily")).toEqual({ type: "daily" });
    expect(parseRecurrence("FREQ=DAILY")).toEqual({ type: "daily" });
    expect(parseRecurrence("weekdays")).toEqual({ type: "weekdays" });
    expect(parseRecurrence("monthly")).toEqual({ type: "monthly" });
    expect(parseRecurrence("FREQ=WEEKLY;BYDAY=MO,WE")).toEqual({
      type: "weekly",
      days: [1, 3],
    });
    expect(parseRecurrence("weekly:FR,MO")).toEqual({ type: "weekly", days: [1, 5] });
    expect(parseRecurrence("")).toBeNull();
    expect(parseRecurrence("sometimes")).toBeNull();
  });

  it("formats and round-trips serialized rules", () => {
    expect(formatRecurrence({ type: "daily" })).toBe("Daily");
    expect(formatRecurrence({ type: "weekdays" })).toBe("Weekdays");
    expect(formatRecurrence({ type: "monthly" })).toBe("Monthly");
    expect(formatRecurrence({ type: "weekly", days: [1, 3, 5] })).toBe("Mon, Wed, Fri");
    expect(serializeRecurrence({ type: "daily" })).toBe("daily");
    expect(serializeRecurrence({ type: "weekdays" })).toBe("weekdays");
    expect(serializeRecurrence({ type: "monthly" })).toBe("monthly");
    expect(serializeRecurrence({ type: "weekly", days: [1, 5] })).toBe("weekly:MO,FR");
    expect(recurrenceFormState("weekly:MO,FR")).toEqual({ kind: "weekly", days: [1, 5] });
    expect(recurrenceFormState("daily")).toEqual({ kind: "daily", days: [] });
    expect(recurrenceFormState(null)).toEqual({ kind: "none", days: [] });
  });
});

describe("nextOccurrenceDate", () => {
  it("advances daily across the year boundary", () => {
    freeze("2026-12-31");
    expect(nextOccurrenceDate({ type: "daily" }, "2026-12-31")).toBe("2027-01-01");
  });

  it("skips weekends for weekday recurrence", () => {
    freeze("2027-01-08"); // Friday
    expect(nextOccurrenceDate({ type: "weekdays" }, "2027-01-08")).toBe("2027-01-11");

    freeze("2027-01-11"); // Monday
    expect(nextOccurrenceDate({ type: "weekdays" }, "2027-01-11")).toBe("2027-01-12");
  });

  it("picks the next matching weekday for weekly recurrence", () => {
    freeze("2027-01-05"); // Tuesday
    expect(
      nextOccurrenceDate({ type: "weekly", days: [1, 3] }, "2027-01-05"),
    ).toBe("2027-01-06"); // Wednesday
    expect(
      nextOccurrenceDate({ type: "weekly", days: [1] }, "2027-01-05"),
    ).toBe("2027-01-11"); // next Monday
  });

  it("clamps monthly recurrence on the 31st in Feb and April", () => {
    freeze("2027-01-31");
    expect(nextOccurrenceDate({ type: "monthly" }, "2027-01-31")).toBe("2027-02-28");

    freeze("2028-01-31");
    expect(nextOccurrenceDate({ type: "monthly" }, "2028-01-31")).toBe("2028-02-29");
  });

  it("catches up recurring tasks that were missed", () => {
    freeze("2027-06-15");
    expect(nextOccurrenceDate({ type: "daily" }, "2027-06-01")).toBe("2027-06-15");
    expect(nextOccurrenceDate({ type: "weekly", days: [1] }, "2027-06-01")).toBe(
      "2027-06-21",
    );
  });
});
