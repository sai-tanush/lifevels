import { describe, expect, it } from "vitest";
import { formatInTimeZone } from "./dates";
import { parseQuickTaskInput } from "./task-quick-add";

const TODAY = "2027-03-10"; // Wednesday
const AREAS = [
  { id: "area-finance", name: "Finance" },
  { id: "area-health", name: "Health" },
  { id: "area-growth", name: "Personal Growth" },
];

function parse(input: string) {
  return parseQuickTaskInput(input, { today: TODAY, areas: AREAS });
}

describe("quick add task parser", () => {
  it("parses the example: Pay rent tomorrow p1 #finance", () => {
    expect(parse("Pay rent tomorrow p1 #finance")).toEqual({
      title: "Pay rent",
      dueDate: "2027-03-11",
      priority: "urgent",
      areaId: "area-finance",
    });
  });

  it.each([
    ["Call Mum today", "Call Mum", TODAY],
    ["Call Mum tomorrow", "Call Mum", "2027-03-11"],
    ["Call Mum tmr", "Call Mum", "2027-03-11"],
    ["Call Mum in 3 days", "Call Mum", "2027-03-13"],
    ["Call Mum next week", "Call Mum", "2027-03-17"],
    ["Call Mum mon", "Call Mum", "2027-03-15"],
    ["Call Mum tue", "Call Mum", "2027-03-16"],
    ["Call Mum wed", "Call Mum", "2027-03-17"],
    ["Call Mum thu", "Call Mum", "2027-03-11"],
    ["Call Mum fri", "Call Mum", "2027-03-12"],
    ["Call Mum sat", "Call Mum", "2027-03-13"],
    ["Call Mum sun", "Call Mum", "2027-03-14"],
    ["Call Mum 2027-03-05", "Call Mum", "2027-03-05"],
    ["Call Mum 5 apr", "Call Mum", "2027-04-05"],
    ["Call Mum 15 feb", "Call Mum", "2028-02-15"],
    ["Call Mum 31 feb", "Call Mum 31 feb", null],
    ["Call Mum 2027-13-40", "Call Mum 2027-13-40", null],
  ])("parses date in %j", (input, title, dueDate) => {
    const result = parse(input);
    expect(result.title).toBe(title);
    expect(result.dueDate).toBe(dueDate);
  });

  it.each([
    ["Ship it p1", "urgent"],
    ["Ship it p2", "high"],
    ["Ship it p3", "medium"],
    ["Ship it p4", "low"],
    ["Ship it P2", "high"],
  ])("maps priority token in %j", (input, expected) => {
    const result = parse(input);
    expect(result.title).toBe("Ship it");
    expect(result.priority).toBe(expected);
  });

  it("maps #area tags case-insensitively and leaves unmatched tags in the title", () => {
    expect(parse("Pay rent #FINANCE")).toMatchObject({
      title: "Pay rent",
      areaId: "area-finance",
    });
    expect(parse("Walk #HEALTH p3")).toMatchObject({
      title: "Walk",
      areaId: "area-health",
      priority: "medium",
    });
    expect(parse("Plan #personal-growth")).toMatchObject({
      title: "Plan",
      areaId: "area-growth",
    });
    expect(parse("Pay rent #nope p1")).toMatchObject({
      title: "Pay rent #nope",
      areaId: null,
      priority: "urgent",
    });
    expect(parse("Pay #finance #nope")).toMatchObject({
      title: "Pay #nope",
      areaId: "area-finance",
    });
  });

  it("returns parsed metadata from anywhere in the text and normalizes spacing", () => {
    expect(parse("Call   Mum  tomorrow   p1 #finance  about rent")).toEqual({
      title: "Call Mum about rent",
      dueDate: "2027-03-11",
      priority: "urgent",
      areaId: "area-finance",
    });
  });

  it("falls back to the original text when everything was consumed", () => {
    expect(parse("tomorrow p1 #finance")).toEqual({
      title: "tomorrow p1 #finance",
      dueDate: "2027-03-11",
      priority: "urgent",
      areaId: "area-finance",
    });
  });

  it("leaves plain titles untouched", () => {
    expect(parse("Write the report")).toEqual({
      title: "Write the report",
      dueDate: null,
      priority: null,
      areaId: null,
    });
  });

  it("keeps text literal (no HTML interpretation)", () => {
    expect(parse("<script>alert(1)</script> tomorrow")).toEqual({
      title: "<script>alert(1)</script>",
      dueDate: "2027-03-11",
      priority: null,
      areaId: null,
    });
  });

  it.each([
    ["", "", null],
    ["   ", "", null],
    ["tomorrow", "tomorrow", "2027-03-11"],
    ["call p1 tomorrow", "call", "2027-03-11"],
    ["buy p5 milk", "buy p5 milk", null],
    ["email #nonexistent", "email #nonexistent", null],
    ["café ☕ tomorrow", "café ☕", "2027-03-11"],
    ["in 0 days", "in 0 days", "2027-03-10"],
    ["in 400 days", "in 400 days", "2028-04-13"],
    ["in 4000 days", "in 4000 days", null],
    ["29 feb", "29 feb", "2028-02-29"],
    ["31 feb", "31 feb", null],
    ["monday.com", "monday.com", null],
    ["foo.monday", "foo.monday", null],
    ["stoday", "stoday", null],
    ["saturate", "saturate", null],
    ["mark", "mark", null],
    ["Pay #finance.com", "Pay #finance.com", null],
    ["p1.com", "p1.com", null],
  ])("handles boundary input %j", (input, title, dueDate) => {
    const result = parse(input);
    expect(result.title).toBe(title);
    expect(result.dueDate).toBe(dueDate);
  });

  it("keeps a 3000-character title intact for the action to reject", () => {
    const long = "a".repeat(3000);
    expect(parse(long).title).toBe(long);
  });

  it("rolls weekday names forward and never treats today as this weekday", () => {
    const monday = { today: "2027-03-08", areas: AREAS };
    expect(parseQuickTaskInput("mon", monday)).toEqual({
      title: "mon",
      dueDate: "2027-03-15",
      priority: null,
      areaId: null,
    });
    expect(parseQuickTaskInput("Call Mum mon.", monday).dueDate).toBe("2027-03-15");
  });

  it("handles month-end, year-end and leap-day rollovers", () => {
    const eve = { today: "2027-12-31", areas: AREAS };
    expect(parseQuickTaskInput("Call Mum tomorrow", eve).dueDate).toBe("2028-01-01");
    expect(parseQuickTaskInput("Call Mum 1 jan", eve).dueDate).toBe("2028-01-01");
    expect(parseQuickTaskInput("Call Mum 31 dec", eve).dueDate).toBe("2027-12-31");
    expect(
      parseQuickTaskInput("Call Mum 30 jan", { today: "2027-01-31", areas: AREAS }).dueDate,
    ).toBe("2028-01-30");
    expect(
      parseQuickTaskInput("Call Mum 29 feb", { today: "2028-03-01", areas: AREAS }).dueDate,
    ).toBe("2032-02-29");
    expect(
      parseQuickTaskInput("Call Mum 29 feb 2028", { today: "2027-03-10", areas: AREAS }).dueDate,
    ).toBe("2028-02-29");
  });

  it("resolves due words from the user's local today, not IST", () => {
    // 23:30 on 24 Dec in Los Angeles is already 25 Dec in Kolkata.
    const instant = new Date("2026-12-25T07:30:00Z");
    const laToday = formatInTimeZone(instant, "America/Los_Angeles");
    const istToday = formatInTimeZone(instant, "Asia/Kolkata");
    expect(laToday).toBe("2026-12-24");
    expect(istToday).toBe("2026-12-25");
    expect(parseQuickTaskInput("Call Mum tomorrow", { today: laToday, areas: AREAS }).dueDate).toBe(
      "2026-12-25",
    );
    expect(
      parseQuickTaskInput("Call Mum tomorrow", { today: istToday, areas: AREAS }).dueDate,
    ).toBe("2026-12-26");
  });
});
