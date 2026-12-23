import { describe, expect, it } from "vitest";
import { CATEGORY_HINTS } from "./playbook";
import {
  chooseCategoryForText,
  detectTaskIntent,
  extractJournalTextFromText,
  extractTaskTitleFromText,
  moneyDirectionCuesForTool,
  sanitizeUserWordsField,
  userWordsEvidence,
} from "./evidence";
import {
  extractDateInfoFromText,
  resolveAgentDate,
  resolveDateExpressionInfo,
} from "./dates";

const TODAY = "2026-12-22";
const CATEGORIES = [
  "Rent", "Food", "Groceries", "Transport", "Shopping", "Bills & Utilities",
  "Subscriptions", "Health", "Education", "Travel", "Entertainment",
  "Investments/SIP", "Gifts", "Salary", "Freelance", "Interest", "Other",
];

describe("round 4 hint coverage and stemming", () => {
  it("has at least 60 hints for every default category", () => {
    const counts = new Map<string, number>();
    for (const category of Object.values(CATEGORY_HINTS)) {
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    for (const category of CATEGORIES) {
      expect(counts.get(category) ?? 0, category).toBeGreaterThanOrEqual(60);
    }
  });

  it("matches plural and stem variants", () => {
    expect(chooseCategoryForText("paid electricity bills", CATEGORIES, []).category).toBe("Bills & Utilities");
    expect(chooseCategoryForText("phone recharged", CATEGORIES, []).category).toBe("Bills & Utilities");
    expect(chooseCategoryForText("bigbasket order 1540", CATEGORIES, []).category).toBe("Groceries");
    expect(chooseCategoryForText("ordered groceries", CATEGORIES, []).category).toBe("Groceries");
    expect(chooseCategoryForText("spent 300 on stuff", CATEGORIES, [], "Food")).toEqual({ category: "Food", assumed: true });
    expect(chooseCategoryForText("spent 300 on stuff", CATEGORIES, [])).toEqual({ category: "Other", assumed: true });
  });
});

describe("round 4 direction and task intent", () => {
  it("keeps cashback on an order as income", () => {
    expect(moneyDirectionCuesForTool("add_income", "got 50 rupees cashback on my order")).toMatchObject({
      income: true,
    });
  });

  it("detects task intent and extracts titles from user words", () => {
    const phrases: Array<[string, ReturnType<typeof detectTaskIntent>]> = [
      ["task: file taxes", "add"],
      ["todo: buy milk", "add"],
      ["new task to call mom", "add"],
      ["add a task to pay rent", "add"],
      ["remind me to book tickets", "add"],
      ["yaad dilana electric bill", "add"],
      ["task add karo: gym", "add"],
      ["file taxes is done", "complete"],
      ["finished the dentist task", "complete"],
      ["kar diya task", "complete"],
      ["ho gaya task", "complete"],
      ["mark task done", "complete"],
      ["move electricity bill to next friday", "reschedule"],
      ["postpone gym task", "reschedule"],
      ["reschedule call", "reschedule"],
      ["push the task to tomorrow", "reschedule"],
      ["prepone meeting", "reschedule"],
      ["delay task", "reschedule"],
      ["aage badhao task", "reschedule"],
      ["spent 300 on lunch", "none"],
    ];
    for (const [text, expected] of phrases) expect(detectTaskIntent(text), text).toBe(expected);
    expect(extractTaskTitleFromText("remind me to buy milk tomorrow", "add")).toBe("buy milk");
    expect(extractTaskTitleFromText("task: file taxes by end of month", "add")).toBe("file taxes");
    expect(extractTaskTitleFromText("file taxes done", "complete")).toBe("file taxes");
    expect(extractTaskTitleFromText("move electricity bill to next friday", "reschedule")).toBe("electricity bill");
    expect(extractJournalTextFromText("journal: today was productive")).toBe("today was productive");
  });

  it("keeps only user words for notes and titles", () => {
    expect(userWordsEvidence("lunch with team", "spent 300 on lunch with team")).toEqual({ valid: true, filtered: "lunch with team" });
    expect(userWordsEvidence("invented fancy note", "spent 300 on lunch")).toEqual({ valid: false, filtered: "" });
    expect(sanitizeUserWordsField("lunch invented", "spent 300 on lunch")).toBe("lunch");
  });
});

describe("round 4 explicit dates without year", () => {
  it("resolves day+month for past money and future tasks", () => {
    expect(resolveDateExpressionInfo("15 December", TODAY, "past")).toEqual({ kind: "date", date: "2026-12-15" });
    expect(resolveDateExpressionInfo("15th December", TODAY, "past")).toEqual({ kind: "date", date: "2026-12-15" });
    expect(resolveDateExpressionInfo("Dec 15", TODAY, "past")).toEqual({ kind: "date", date: "2026-12-15" });
    expect(resolveDateExpressionInfo("15/12", TODAY, "past")).toEqual({ kind: "date", date: "2026-12-15" });
    expect(resolveDateExpressionInfo("15-12", TODAY, "past")).toEqual({ kind: "date", date: "2026-12-15" });
    expect(resolveDateExpressionInfo("25 December", TODAY, "future")).toEqual({ kind: "date", date: "2026-12-25" });
    expect(resolveDateExpressionInfo("5 Jan", TODAY, "future")).toEqual({ kind: "date", date: "2027-01-05" });
  });

  it("resolves day-only most recent for past and next for future", () => {
    expect(resolveDateExpressionInfo("15th", TODAY, "past")).toEqual({ kind: "date", date: "2026-12-15" });
    expect(resolveDateExpressionInfo("15th", TODAY, "future")).toEqual({ kind: "date", date: "2027-01-15" });
    expect(resolveDateExpressionInfo("the 3rd", TODAY, "future")).toEqual({ kind: "date", date: "2027-01-03" });
    expect(resolveDateExpressionInfo("the 25th", TODAY, "future")).toEqual({ kind: "date", date: "2026-12-25" });
    expect(resolveDateExpressionInfo("the 25th", TODAY, "past")).toEqual({ kind: "date", date: "2026-11-25" });
  });

  it("asks only when the nearest past date is more than 11 months back", () => {
    const ambiguous = resolveDateExpressionInfo("5 Jan", TODAY, "past");
    expect(ambiguous).toEqual({
      kind: "ambiguous",
      readings: [
        { date: "2026-01-05", label: "2026-01-05" },
        { date: "2027-01-05", label: "2027-01-05" },
      ],
    });
    expect(() => resolveAgentDate("5 Jan", { today: TODAY }, "date", "past")).toThrow(/could mean/);
    expect(resolveDateExpressionInfo("15 Jan", TODAY, "past")?.kind).toBe("ambiguous");
    expect(resolveDateExpressionInfo("15 Feb", TODAY, "past")).toEqual({ kind: "date", date: "2026-02-15" });
    expect(resolveDateExpressionInfo("25 Feb", TODAY, "past")).toEqual({ kind: "date", date: "2026-02-25" });
    expect(resolveDateExpressionInfo("31 Feb", TODAY, "past")).toBeNull();
    expect(extractDateInfoFromText("paid 700 on 15th December", TODAY, { dateIntent: "past" }).dates).toContain("2026-12-15");
    expect(extractDateInfoFromText("paid 700 for gym on 15/12", TODAY, { dateIntent: "past" }).dates).toContain("2026-12-15");
    expect(extractDateInfoFromText("paid 700 for gym on 15-12", TODAY, { dateIntent: "past" }).dates).toContain("2026-12-15");
    expect(extractDateInfoFromText("paid 700 on 5 Jan", TODAY, { dateIntent: "past" }).ambiguities).toHaveLength(1);
  });
});
