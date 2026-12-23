import { describe, expect, it } from "vitest";
import {
  chooseCategoryForText,
  classifyMoneyDirection,
  contradictsCategory,
  moneyDirectionCuesForTool,
} from "./evidence";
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
    ["spent 300 on stuff", "Food", true],
    ["spent 1200 on that thing", "Food", true],
    ["bought a new laptop today", "Shopping", false],
  ] as const)("chooses %s -> %s (assumed=%s)", (text, expected, assumed) => {
    const choice = chooseCategoryForText(text, CATEGORIES, RECENT, "Food");
    expect(choice).toEqual({ category: expected, assumed });
  });

  it("uses Other only when there is no hint, recent match or model suggestion", () => {
    expect(chooseCategoryForText("spent 300 on stuff", CATEGORIES, RECENT)).toEqual({
      category: "Other",
      assumed: true,
    });
    expect(chooseCategoryForText("spent 300 on stuff", CATEGORIES, RECENT, "Food")).toEqual({
      category: "Food",
      assumed: true,
    });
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

describe("money direction cues", () => {
  const phrases: Array<[string, "expense" | "income" | "unclear"]> = [
    ["spent 450 on lunch", "expense"],
    ["paid 300 for groceries", "expense"],
    ["bought a laptop", "expense"],
    ["purchase tickets", "expense"],
    ["recharged my phone for 299", "expense"],
    ["electricity bill 1500", "expense"],
    ["paid rent 12000", "expense"],
    ["emi of 8500 got debited today", "expense"],
    ["school fees 2000", "expense"],
    ["ordered pizza", "expense"],
    ["gave 500 to mom", "expense"],
    ["sent 2000 to mom", "expense"],
    ["transferred out 1000", "expense"],
    ["ate hundred on cab", "expense"],
    ["dinner with friends 1200", "expense"],
    ["received salary 50000", "income"],
    ["got paid 1500", "income"],
    ["salary credited", "income"],
    ["got a 450 refund from amazon", "income"],
    ["cashback of 120 credited", "income"],
    ["earned 2000 freelance", "income"],
    ["got 500 from Ravi", "income"],
    ["interest credited", "income"],
    ["dividend received", "income"],
    ["bonus 10000", "income"],
    ["paid me 500", "income"],
    ["paid me back 500", "income"],
    ["reimbursement received", "income"],
    ["transferred in 500", "income"],
    ["kharch 250 on lunch", "expense"],
    ["250 ka auto liya", "expense"],
    ["medicine liya", "expense"],
    ["bill bhara", "expense"],
    ["recharge kiya", "expense"],
    ["tickets kharide", "expense"],
    ["milk li", "expense"],
    ["500 rupaye diya", "expense"],
    ["school fees bhara", "expense"],
    ["1000 chukaya", "expense"],
    ["salary aaya", "income"],
    ["freelance se 5000 mile", "income"],
    ["500 mila", "income"],
    ["300 aaya", "income"],
    ["bonus mila", "income"],
    ["cashback mila", "income"],
    ["लंच पर 250 खर्च", "expense"],
    ["दवा लिया", "expense"],
    ["बिल भरा", "expense"],
    ["किराया दिया", "expense"],
    ["रिचार्ज किया", "expense"],
    ["सामान खरीदा", "expense"],
    ["500 का भुगतान", "expense"],
    ["500 मिला", "income"],
    ["सैलरी आई", "income"],
    ["वेतन मिला", "income"],
    ["बोनस मिला", "income"],
    ["रिफंड मिला", "income"],
    ["200 ka recharge aur 500 salary mili", "unclear"],
    ["200 for something", "expense"],
    ["paid 1200 for netflix on my credit card", "expense"],
  ];

  it.each(phrases)("classifies %s as %s", (phrase, expected) => {
    expect(classifyMoneyDirection(phrase)).toBe(expected);
  });

  it("never classifies a recharge as income", () => {
    expect(classifyMoneyDirection("recharged my phone for 299")).toBe("expense");
    expect(classifyMoneyDirection("did a 299 recharge for my phone")).toBe("expense");
    expect(moneyDirectionCuesForTool("add_income", "recharged my phone for 299")).toEqual({
      expense: true,
      income: false,
    });
  });

  it("scopes direction per clause for multi-intent messages", () => {
    const text = "spent 400 on cab and received 5000 salary";
    expect(classifyMoneyDirection(text)).toBe("unclear");
    expect(moneyDirectionCuesForTool("add_expense", text)).toEqual({
      expense: true,
      income: false,
    });
    expect(moneyDirectionCuesForTool("add_income", text)).toEqual({
      expense: false,
      income: true,
    });
  });
});
