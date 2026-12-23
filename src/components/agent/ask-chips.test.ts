import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import {
  ASK_OTHER_LABEL,
  AskChips,
  askMessageState,
  buildAskGroups,
  dispatchAskChip,
  nextRovingIndex,
  rovingTabIndex,
} from "./ask-chips";

const noop = () => undefined;

const MESSAGES = [
  { id: "u1", role: "user" as const, content: "spent 300 on snacks" },
  { id: "a1", role: "assistant" as const, content: "Which account?" },
  { id: "u2", role: "user" as const, content: "HDFC Savings" },
  { id: "a2", role: "assistant" as const, content: "I drafted the expense." },
];

function renderAskChips(
  props: Partial<React.ComponentProps<typeof AskChips>> = {},
): string {
  return renderToStaticMarkup(
    React.createElement(AskChips, {
      messageId: "a1",
      asks: [
        {
          question: "Which account did you mean?",
          options: ["HDFC Savings", "ICICI Credit Card"],
          field: "account",
        },
      ],
      active: true,
      answerText: null,
      sending: false,
      onSend: noop,
      onFocusComposer: noop,
      ...props,
    }),
  );
}

describe("ask_user chip state", () => {
  it("is active only for the last assistant message when no later user message exists", () => {
    const messages = [
      { id: "u1", role: "user" as const, content: "spent 300 on snacks" },
      { id: "a1", role: "assistant" as const, content: "Which account?" },
    ];
    expect(askMessageState(messages, "a1")).toEqual({ active: true, answerText: null });

    expect(askMessageState(MESSAGES, "a1")).toEqual({
      active: false,
      answerText: "HDFC Savings",
    });
    expect(askMessageState(MESSAGES, "a2")).toEqual({ active: true, answerText: null });

    // An earlier question stays inert even while a newer one is open.
    const twoQuestions = [
      ...MESSAGES,
      {
        id: "a3",
        role: "assistant" as const,
        content: "Which category?",
      },
    ];
    expect(askMessageState(twoQuestions, "a1")).toEqual({
      active: false,
      answerText: "HDFC Savings",
    });
    expect(askMessageState(twoQuestions, "a3")).toEqual({ active: true, answerText: null });
  });

  it("reloads a persisted answered conversation with the sent chip marked and the chips inert", () => {
    const groups = buildAskGroups(
      [
        {
          question: "Which account?",
          options: ["HDFC Savings", "ICICI Credit Card"],
        },
      ],
      "HDFC Savings",
    );
    expect(groups[0].options).toEqual([
      { label: "HDFC Savings", sent: true },
      { label: "ICICI Credit Card", sent: false },
    ]);
    expect(buildAskGroups([{ question: "Which?", options: ["A", "B"] }], "A")[0].options[0].sent).toBe(
      true,
    );
    expect(buildAskGroups([{ question: "Which?", options: ["A", "B"] }], "Other")[0].options).toEqual([
      { label: "A", sent: false },
      { label: "B", sent: false },
    ]);
  });

  it("keeps at most three question groups per message", () => {
    const asks = [
      { question: "One?", options: ["A", "B"] },
      { question: "Two?", options: ["C", "D"] },
      { question: "Three?", options: ["E", "F"] },
      { question: "Four?", options: ["G", "H"] },
    ];
    expect(buildAskGroups(asks, null)).toHaveLength(3);
  });
});

describe("roving focus and chip actions", () => {
  it("moves and wraps within a group with arrow keys and Home/End", () => {
    expect(nextRovingIndex("ArrowRight", 0, 3)).toBe(1);
    expect(nextRovingIndex("ArrowDown", 2, 3)).toBe(0);
    expect(nextRovingIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(nextRovingIndex("ArrowUp", 1, 3)).toBe(0);
    expect(nextRovingIndex("Home", 2, 3)).toBe(0);
    expect(nextRovingIndex("End", 0, 3)).toBe(2);
    expect(nextRovingIndex("Tab", 1, 3)).toBeNull();
    expect(nextRovingIndex("ArrowRight", 0, 0)).toBeNull();
    expect(rovingTabIndex(0, 0)).toBe(0);
    expect(rovingTabIndex(0, 1)).toBe(-1);
  });

  it("sends exactly the option label and only focuses the composer for Other", () => {
    const onSend = vi.fn();
    const onFocusComposer = vi.fn();
    dispatchAskChip("option", "ICICI Credit Card", { onSend, onFocusComposer });
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledWith("ICICI Credit Card");
    expect(onFocusComposer).not.toHaveBeenCalled();

    dispatchAskChip("other", ASK_OTHER_LABEL, { onSend, onFocusComposer });
    expect(onFocusComposer).toHaveBeenCalledTimes(1);
    expect(onSend).toHaveBeenCalledTimes(1);
  });
});

describe("AskChips rendering", () => {
  it("renders the question and option buttons in a group named by the question", () => {
    const html = renderAskChips();
    expect(html).toContain('role="group"');
    expect(html).toContain('aria-labelledby="ask-a1-0"');
    expect(html).toContain('id="ask-a1-0"');
    expect(html).toContain("Which account did you mean?");
    expect(html).toContain('data-testid="ask-chip"');
    expect(html).toContain("HDFC Savings");
    expect(html).toContain("ICICI Credit Card");
    expect(html).toContain(`data-testid="ask-chip-other"`);
    expect(html).toContain(ASK_OTHER_LABEL);
    expect(html).toContain("min-h-11");
    expect(html).toContain("flex-wrap");
    expect(html).toContain('aria-pressed="false"');
    expect(html).toContain('tabindex="0"');
    expect(html).toContain('tabindex="-1"');
    expect(html).not.toContain('disabled=""');
  });

  it("renders up to three separate groups", () => {
    const html = renderAskChips({
      asks: [
        { question: "Which account?", options: ["HDFC Savings", "ICICI Credit Card"] },
        { question: "Which category?", options: ["Food", "Groceries"] },
        { question: "What amount?", options: ["₹300", "₹500"] },
      ],
    });
    expect(html.match(/data-testid="ask-group"/g)).toHaveLength(3);
    expect(html).toContain('aria-labelledby="ask-a1-0"');
    expect(html).toContain('aria-labelledby="ask-a1-1"');
    expect(html).toContain('aria-labelledby="ask-a1-2"');
  });

  it("keeps answered chips visible but disabled and marks the sent option", () => {
    const html = renderAskChips({ active: false, answerText: "ICICI Credit Card" });
    expect(html).toContain('data-active="false"');
    expect(html).toContain('data-state="sent"');
    expect(html).toContain("Sent");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="ask-chip"/);
    expect(html).toContain("HDFC Savings");
    expect(html).toContain("ICICI Credit Card");
    expect(html).toContain("opacity-70");
    expect(html).toMatch(/aria-pressed="true"/);
  });

  it("disables chips while a send is in flight", () => {
    const html = renderAskChips({ sending: true });
    expect(html).toMatch(/<button[^>]*disabled=""/);
    expect(html).toContain("cursor-default");
  });

  it("shows a compact Answer by voice control only when voice is enabled and the question is open", () => {
    const voice = { enabled: true, active: false, onAnswerByVoice: noop };
    const html = renderAskChips({ voice });
    expect(html).toContain('data-testid="ask-voice-answer"');
    expect(html).toContain("Answer by voice");
    expect(html).toContain('aria-pressed="false"');

    expect(
      renderAskChips({ voice: { ...voice, active: true } }),
    ).toContain('aria-pressed="true"');
    expect(renderAskChips({ active: false, voice })).not.toContain("ask-voice-answer");
    expect(
      renderAskChips({ voice: { ...voice, enabled: false } }),
    ).not.toContain("ask-voice-answer");
  });

  it("renders a free-text question without option chips", () => {
    const html = renderAskChips({ asks: [{ question: "What should I write?" }] });
    expect(html).toContain("What should I write?");
    expect(html).not.toContain('data-testid="ask-chip"');
  });
});
