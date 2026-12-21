import { describe, expect, it } from "vitest";
import {
  buildBuiltInRules,
  buildCategorizeRules,
  categorize,
  categorizeNarration,
  type CategoryLike,
  type UserRuleLike,
} from "./categorize";

const CATEGORIES: CategoryLike[] = [
  { id: "food", name: "Food", type: "expense" },
  { id: "transport", name: "Transport", type: "expense" },
  { id: "shopping", name: "Shopping", type: "expense" },
  { id: "groceries", name: "Groceries", type: "expense" },
  { id: "subscriptions", name: "Subscriptions", type: "expense" },
  { id: "bills", name: "Bills & Utilities", type: "expense" },
  { id: "investments", name: "Investments/SIP", type: "expense" },
  { id: "health", name: "Health", type: "expense" },
  { id: "salary", name: "Salary", type: "income" },
  { id: "interest", name: "Interest", type: "income" },
  { id: "other-expense", name: "Other", type: "expense" },
];

describe("categorize", () => {
  it("maps built-in merchant keywords to the seeded categories", () => {
    const rules = buildBuiltInRules(CATEGORIES);
    expect(categorize("UPI-SWIGGY-swiggy@icici-1234567890", rules)).toBe("food");
    expect(categorize("POS 4321 AMAZON RETAIL", rules)).toBe("shopping");
    expect(categorize("UPI-UBER-uber@axis-9988776655", rules)).toBe("transport");
    expect(categorize("UPI-BIGBASKET-bigbasket@ybl", rules)).toBe("groceries");
    expect(categorize("NETFLIX SUBSCRIPTION", rules)).toBe("subscriptions");
    expect(categorize("BESCOM ELECTRICITY BILL", rules)).toBe("bills");
    expect(categorize("ZERODHA SIP", rules)).toBe("investments");
    expect(categorize("NEFT SYNTHETIC LABS SALARY", rules)).toBe("salary");
    expect(categorize("INTEREST CREDIT", rules)).toBe("interest");
    expect(categorize("UPI-SWIGGY", buildBuiltInRules(CATEGORIES))).toBe("food");
  });

  it("does not use short defaults inside longer words", () => {
    const rules = buildBuiltInRules(CATEGORIES);
    expect(categorize("SYNTHETIC SALES PROCEEDS", rules)).toBeNull();
  });

  it("returns null when no rule matches", () => {
    expect(categorize("UPI-UNKNOWN-someone@upi-1234", buildBuiltInRules(CATEGORIES))).toBeNull();
  });

  it("lets user rules win over built-in defaults", () => {
    const userRules: UserRuleLike[] = [
      { pattern: "swiggy", match: "contains", categoryId: "shopping", priority: 100 },
    ];
    expect(categorizeNarration("UPI-SWIGGY-swiggy@icici", CATEGORIES, userRules)).toBe(
      "shopping",
    );
    const builtIn = buildCategorizeRules(CATEGORIES, userRules);
    expect(categorize("UPI-UBER-uber@axis", builtIn)).toBe("transport");
  });

  it("supports contains, starts_with and priority order", () => {
    const userRules: UserRuleLike[] = [
      { pattern: "UPI-SCHOOL", match: "starts_with", categoryId: "health", priority: 200 },
      { pattern: "school", match: "contains", categoryId: "shopping", priority: 100 },
      { pattern: "UPI-SCHOOL", match: "starts_with", categoryId: "food", priority: 50 },
    ];
    const rules = buildCategorizeRules(CATEGORIES, userRules);
    expect(categorize("UPI-SCHOOL FEES", rules)).toBe("food");
    expect(categorize("NEFT SCHOOL FEES", rules)).toBe("shopping");
  });

  it("skips built-in rules whose category does not exist", () => {
    const rules = buildBuiltInRules([{ id: "food", name: "Food", type: "expense" }]);
    expect(categorize("SWIGGY ORDER", rules)).toBe("food");
    expect(categorize("UBER RIDE", rules)).toBeNull();
  });
});
