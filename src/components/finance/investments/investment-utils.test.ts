import { describe, expect, it } from "vitest";
import {
  buildHoldingTimeline,
  customTypesFromHoldings,
  groupByInvestmentType,
  isValuationStale,
  valuationUpdatedLabel,
} from "./investment-utils";

describe("customTypesFromHoldings", () => {
  it("keeps only types outside the built-in list, unique and sorted", () => {
    expect(
      customTypesFromHoldings([
        { type: "stock" },
        { type: "P2P" },
        { type: "art" },
        { type: "P2P" },
        { type: " " },
      ]),
    ).toEqual(["art", "P2P"]);
  });
});

describe("staleness helpers", () => {
  it("treats values older than 45 days as stale and never-valued as not stale", () => {
    expect(isValuationStale(null, "2027-03-31")).toBe(false);
    expect(isValuationStale("2027-02-14", "2027-03-31")).toBe(false);
    expect(isValuationStale("2027-02-13", "2027-03-31")).toBe(true);
    expect(isValuationStale("2027-03-31", "2027-03-31")).toBe(false);
  });

  it("formats the last updated label", () => {
    expect(valuationUpdatedLabel(null)).toBe("Not valued yet");
    expect(valuationUpdatedLabel("2027-03-12")).toBe("Updated 12 Mar");
  });
});

describe("buildHoldingTimeline", () => {
  const flows = [
    { date: "2027-01-05", deltaPaise: 10_000_00 },
    { date: "2027-02-05", deltaPaise: 5_000_00 },
  ];
  const valuations = [
    { date: "2027-01-20", valuePaise: 10_500_00 },
    { date: "2027-03-10", valuePaise: 17_000_00 },
  ];

  it("carries value forward after contributions and ends today", () => {
    const points = buildHoldingTimeline(flows, valuations, "2027-03-31");
    expect(points).toEqual([
      {
        date: "2027-01-05",
        label: "5 Jan",
        full: "5 Jan 2027",
        valuePaise: 10_000_00,
        investedPaise: 10_000_00,
      },
      {
        date: "2027-01-20",
        label: "20 Jan",
        full: "20 Jan 2027",
        valuePaise: 10_500_00,
        investedPaise: 10_000_00,
      },
      {
        date: "2027-02-05",
        label: "5 Feb",
        full: "5 Feb 2027",
        valuePaise: 15_500_00,
        investedPaise: 15_000_00,
      },
      {
        date: "2027-03-10",
        label: "10 Mar",
        full: "10 Mar 2027",
        valuePaise: 17_000_00,
        investedPaise: 15_000_00,
      },
      {
        date: "2027-03-31",
        label: "31 Mar",
        full: "31 Mar 2027",
        valuePaise: 17_000_00,
        investedPaise: 15_000_00,
      },
    ]);
  });

  it("ignores future activity and returns no points without history", () => {
    expect(buildHoldingTimeline([], [], "2027-03-31")).toEqual([]);
    const points = buildHoldingTimeline(
      [{ date: "2027-04-01", deltaPaise: 500 }],
      [{ date: "2027-04-02", valuePaise: 900 }],
      "2027-03-31",
    );
    expect(points).toEqual([]);
  });
});

describe("groupByInvestmentType", () => {
  it("groups, labels and sorts by value", () => {
    const groups = groupByInvestmentType([
      { id: "a", type: "stock", valuePaise: 100, investedPaise: 80 },
      { id: "b", type: "mutual_fund", valuePaise: 500, investedPaise: 450 },
      { id: "c", type: "stock", valuePaise: 300, investedPaise: 250 },
      { id: "d", type: "art", valuePaise: 100, investedPaise: 90 },
    ]);
    expect(groups.map((group) => [group.type, group.label, group.valuePaise, group.investedPaise, group.items.length])).toEqual([
      ["mutual_fund", "Mutual fund / SIP", 500, 450, 1],
      ["stock", "Stocks", 400, 330, 2],
      ["art", "art", 100, 90, 1],
    ]);
  });
});
