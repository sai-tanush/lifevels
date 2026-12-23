import { describe, expect, it } from "vitest";
import {
  isCancelAnswer,
  pendingAnswerBlock,
  resolvedAnswerText,
  resolveAskAnswer,
  resolvePendingAnswer,
  type AnswerAsk,
} from "./answers";

const ACCOUNT_ASK: AnswerAsk = {
  question: "Which account should I use?",
  options: ["HDFC Savings", "HDFC Current", "ICICI Credit Card"],
  field: "account",
};

describe("answer binding to a pending ask_user question", () => {
  it("accepts a bare option label case-insensitively", () => {
    expect(resolveAskAnswer("HDFC Current", ACCOUNT_ASK)).toEqual({
      kind: "matched",
      value: "HDFC Current",
      ask: ACCOUNT_ASK,
    });
    expect(resolveAskAnswer("  hdfc savings ", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "HDFC Savings",
    });
  });

  it("accepts a lowercase partial name", () => {
    expect(resolveAskAnswer("current", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "HDFC Current",
    });
    expect(resolveAskAnswer("icici", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "ICICI Credit Card",
    });
    expect(resolveAskAnswer("hdfc", ACCOUNT_ASK)).toEqual({
      kind: "unclear",
      ask: ACCOUNT_ASK,
    });
  });

  it("accepts option numbers (1-based)", () => {
    expect(resolveAskAnswer("2", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "HDFC Current",
    });
    expect(resolveAskAnswer("option 1", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "HDFC Savings",
    });
    expect(resolveAskAnswer("3rd", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "ICICI Credit Card",
    });
    expect(resolveAskAnswer("9", ACCOUNT_ASK)).toMatchObject({ kind: "unclear" });
  });

  it("accepts ordinals and Hinglish ordinals", () => {
    for (const answer of ["the first one", "first one", "first", "pehla wala", "पहला वाला"]) {
      expect(resolveAskAnswer(answer, ACCOUNT_ASK)).toMatchObject({
        kind: "matched",
        value: "HDFC Savings",
      });
    }
    expect(resolveAskAnswer("doosra wala", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "HDFC Current",
    });
    expect(resolveAskAnswer("last one", ACCOUNT_ASK)).toMatchObject({
      kind: "matched",
      value: "ICICI Credit Card",
    });
  });

  it("resolves 'same as before' from earlier user messages", () => {
    expect(
      resolveAskAnswer("same as before", ACCOUNT_ASK, ["spent 600 on dinner", "HDFC Current"]),
    ).toMatchObject({ kind: "matched", value: "HDFC Current" });
    expect(
      resolveAskAnswer("same as before", ACCOUNT_ASK, ["spent 600 on dinner", "2"]),
    ).toMatchObject({ kind: "matched", value: "HDFC Current" });
    expect(resolveAskAnswer("same as before", ACCOUNT_ASK, ["spent 600 on dinner"])).toMatchObject({
      kind: "unclear",
    });
  });

  it("matches annotated date options by date or label", () => {
    const ask: AnswerAsk = {
      question: "Did kal mean yesterday or tomorrow?",
      options: ["2026-12-21 (yesterday)", "2026-12-23 (tomorrow)"],
      field: "date",
    };
    expect(resolveAskAnswer("yesterday", ask)).toMatchObject({
      kind: "matched",
      value: "2026-12-21 (yesterday)",
    });
    expect(resolveAskAnswer("2026-12-23", ask)).toMatchObject({
      kind: "matched",
      value: "2026-12-23 (tomorrow)",
    });
    expect(resolveAskAnswer("2", ask)).toMatchObject({
      kind: "matched",
      value: "2026-12-23 (tomorrow)",
    });
    expect(resolveAskAnswer("today", ask)).toMatchObject({ kind: "unclear" });
  });

  it("keeps free text for questions without options", () => {
    const ask: AnswerAsk = { question: "How much did you spend?", field: "amount" };
    expect(resolveAskAnswer("450", ask)).toEqual({
      kind: "text",
      value: "450",
      ask,
    });
  });

  it("treats never mind and similar non-answers as a clean cancel", () => {
    for (const text of ["never mind", "Never mind.", "cancel", "forget it", "rehne do", "chhodo"]) {
      expect(isCancelAnswer(text)).toBe(true);
      expect(resolveAskAnswer(text, ACCOUNT_ASK)).toEqual({ kind: "cancel" });
    }
    expect(isCancelAnswer("HDFC Current")).toBe(false);
    expect(resolveAskAnswer("never mind", ACCOUNT_ASK)).toEqual({ kind: "cancel" });
  });

  it("resolves all asks from a pending message and builds the model block", () => {
    const ask: AnswerAsk = {
      question: "Was this an expense or income?",
      options: ["Expense", "Income"],
      field: "direction",
    };
    const pending = resolvePendingAnswer("pehla wala", [ask]);
    expect(pending).toMatchObject({
      kind: "resolved",
      answers: [{ ask, result: { kind: "matched", value: "Expense" } }],
    });
    expect(resolvedAnswerText(pending, "pehla wala")).toBe("Expense");
    const block = pendingAnswerBlock({
      request: "recharged my phone for 299",
      missing: ["direction"],
      asks: [ask],
      rawAnswer: "pehla wala",
      resolution: pending,
    });
    expect(block).toContain("pending question and answer");
    expect(block).toContain("recharged my phone for 299");
    expect(block).toContain("Expense");
    expect(resolvePendingAnswer("never mind", [ask])).toEqual({ kind: "cancel", answers: [] });
  });
});
