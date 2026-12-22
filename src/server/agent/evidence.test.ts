import { describe, expect, it } from "vitest";
import { chooseCategoryForText, contradictsCategory } from "./evidence";
import { resolveRelativeDayPhrase } from "./normalize";

const CATEGORIES = [
  "Rent",
  "Food",
  "Groceries",
  "Transport",
  "Shopping",
  "Bills & Utilities",
  "Subscriptions",
  "Health",
  "Education",
  "Travel",
  "Entertainment",
  "Investments/SIP",
  "Gifts",
  "Other",
];

const RECENT = [
  { description: "Lunch at office", category: "Food" },
  { description: "Auto to office", category: "Transport" },
  { description: "Groceries weekly", category: "Groceries" },
];

describe("category assumption policy", () => {
  it.each([
    ["paid the milk guy 60 rupees this morning", "Groceries", false],
    ["paid 1200 for netflix on my credit card", "Subscriptions", false],
    ["two movie tickets, 700 total", "Entertainment", false],
    ["emi of 8500 got debited today", "Bills & Utilities", false],
    ["did a 299 recharge for my phone", "Bills & Utilities", false],
    ["gave the idli vendor 40", "Food", false],
    ["gave 500 to mom", "Gifts", false],
    ["kal 250 ki medicine li", "Health", false],
    ["spent 300 on stuff", "Other", true],
    ["spent 1200 on that thing", "Other", true],
    ["bought a new laptop today", "Shopping", false],
  ] as const)("chooses %s -> %s (assumed=%s)", (text, expected, assumed) => {
    const choice = chooseCategoryForText(text, CATEGORIES, RECENT, "Food");
    expect(choice).toEqual({ category: expected, assumed });
  });

  it("falls back to the category of the most similar recent description", () => {
    const recent = [
      { description: "weekend dinner", category: "Food" },
      { description: "weekly household restock", category: "Groceries" },
    ];
    expect(
      chooseCategoryForText("paid 300 for weekly household restock", CATEGORIES, recent),
    ).toEqual({
      category: "Groceries",
      assumed: true,
    });
  });

  it("asks about a category only when the user explicitly contradicts one", () => {
    expect(contradictsCategory("spent 300 on lunch")).toBe(false);
    expect(contradictsCategory("no, put it under Groceries")).toBe(false);
    expect(contradictsCategory("no, make it 500")).toBe(false);
    expect(contradictsCategory("spent 300 on lunch, not Food")).toBe(true);
    expect(contradictsCategory("don't put it under Food")).toBe(true);
    expect(contradictsCategory("the category is wrong")).toBe(true);
  });
});

describe("relative day in evidence re-export", () => {
  it("resolves a past-tense Indian day word", () => {
    expect(resolveRelativeDayPhrase("kal", "kal medicine li", "2026-12-22")).toEqual({
      kind: "date",
      date: "2026-12-21",
    });
  });
});
