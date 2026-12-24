import { describe, expect, it } from "vitest";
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
});
