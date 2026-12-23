import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgentProposalView } from "@/lib/agent-chat-types";
import {
  ProposalCard,
  assumedKeyForField,
  parsePreviewFields,
  proposalSnapshot,
  proposalsUpdatedSince,
  stripAssumedSuffix,
} from "./proposal-card";

function proposal(overrides: Partial<AgentProposalView> = {}): AgentProposalView {
  return {
    id: "action-1",
    tool: "add_expense",
    risk: "money",
    status: "proposed",
    requestText: "spent 450 on lunch",
    input: { amount: 450, account: "HDFC Savings", category: "Food" },
    preview: {
      title: "Add expense: ₹450.00",
      lines: ["Amount: ₹450.00", "Account: HDFC Savings", "Category: Food"],
      risk: "money",
    },
    result: null,
    createdAt: "2027-06-01T10:00:00.000Z",
    appliedAt: null,
    undoable: false,
    canUndo: false,
    autoApplied: false,
    alertId: null,
    ...overrides,
  };
}

function render(value: AgentProposalView, updated = false): string {
  return renderToStaticMarkup(
    React.createElement(ProposalCard, {
      proposal: value,
      updated,
      onUpdated: () => undefined,
    }),
  );
}

describe("ProposalCard states", () => {
  it("shows a money proposal with a Money tag, definition-list fields and action buttons", () => {
    const html = render(proposal());
    expect(html).toContain("Add expense: ₹450.00");
    expect(html).toContain("Money");
    expect(html).toContain('data-risk="money"');
    expect(html).toContain("Confirm");
    expect(html).toContain("Edit");
    expect(html).toContain("Reject");
    expect(html).toContain("<dt");
    expect(html).toContain(">Amount</dt>");
    expect(html).toContain(">₹450.00</dd>");
    expect(html).toContain("tabular-nums");
    expect(html).toContain("bg-warning");
  });

  it("parses preview lines into labelled and unlabelled fields", () => {
    expect(parsePreviewFields(["Due: 2027-06-02", "Note: a: b", "Starts today", "Win: Done"])).toEqual([
      { label: "Due", value: "2027-06-02" },
      { label: "Note", value: "a: b" },
      { label: null, value: "Starts today" },
      { label: "Win", value: "Done" },
    ]);
    expect(parsePreviewFields(undefined)).toEqual([]);
  });

  it("shows applied with Undo when within the 24 hour window", () => {
    const html = render(
      proposal({ status: "applied", undoable: true, canUndo: true, appliedAt: "2027-06-01T10:01:00.000Z" }),
    );
    expect(html).toContain("Applied.");
    expect(html).toContain("Undo");
    expect(html).not.toContain(">Confirm<");
    expect(html).not.toContain("auto-applied-line");
  });

  it("shows applied without Undo when undo is unavailable", () => {
    const html = render(proposal({ status: "applied", undoable: false, canUndo: false }));
    expect(html).toContain("Applied.");
    expect(html).not.toContain("Undo");
  });

  it("marks auto-applied changes with Done and the auto-applied line hook", () => {
    const html = render(
      proposal({ status: "applied", autoApplied: true, undoable: true, canUndo: true }),
    );
    expect(html).toContain('data-testid="auto-applied-line"');
    expect(html).toContain("Done.");
    expect(html).toContain("Undo");
  });

  it("renders plain rejected, undone, expired and failed states", () => {
    expect(render(proposal({ status: "rejected" }))).toContain("Rejected. Nothing changed.");
    expect(render(proposal({ status: "undone" }))).toContain("Undone. The change was reversed.");
    expect(render(proposal({ status: "expired" }))).toContain("Expired. Ask again to make a new change.");
    const failed = render(
      proposal({ status: "failed", result: { error: "Account not found." } }),
    );
    expect(failed).toContain("Account not found.");
    expect(failed).not.toContain(">Confirm<");
  });
});

describe("assumed fields", () => {
  const assumedProposal = proposal({
    preview: {
      title: "Add expense: ₹450.00",
      lines: [
        "Amount: ₹450.00",
        "Type: expense",
        "Account: HDFC Savings",
        "Category: Food (assumed)",
        "Date: 2027-06-01",
        "Direction: expense (corrected from income)",
      ],
      risk: "money",
      assumed: ["category"],
      corrected: ["direction"],
    },
  });

  it("finds assumed fields from the preview metadata and the line suffix", () => {
    const fields = parsePreviewFields(assumedProposal.preview?.lines);
    expect(assumedKeyForField(fields[0], ["category"])).toBeNull();
    expect(assumedKeyForField(fields[3], ["category"])).toBe("category");
    expect(assumedKeyForField({ label: "Category", value: "Food (assumed)" }, undefined)).toBe(
      "category",
    );
    expect(assumedKeyForField({ label: "Due", value: "Tomorrow (assumed)" }, [])).toBe("dueDate");
    expect(stripAssumedSuffix("Food (assumed)")).toBe("Food");
  });

  it("styles an assumed line with a text tag and an inline Change action without hiding money fields", () => {
    const html = render(assumedProposal);
    expect(html).toContain('data-testid="assumed-tag"');
    expect(html).toContain(">Assumed<");
    expect(html).toContain(">Food<");
    expect(html).not.toContain("Food (assumed)");
    expect(html).toContain('data-testid="assumed-change-category"');
    expect(html).toContain('aria-label="Change Category"');
    expect(html).toContain(">Change<");
    // Money fields stay visible alongside the assumption.
    expect(html).toContain("Amount");
    expect(html).toContain("₹450.00");
    expect(html).toContain("Account");
    expect(html).toContain("HDFC Savings");
    expect(html).toContain("Date");
    expect(html).toContain("2027-06-01");
    expect(html).toContain("Direction");
    expect(html).toContain("expense (corrected from income)");
    expect(html).toContain("Money");
  });

  it("does not mark ordinary lines as assumed", () => {
    const html = render(proposal());
    expect(html).not.toContain('data-testid="assumed-tag"');
    expect(html).not.toContain("assumed-change");
  });
});

describe("updated mark", () => {
  it("shows a subtle Updated status only when the card changed", () => {
    expect(render(proposal(), true)).toContain('data-testid="proposal-updated"');
    expect(render(proposal(), true)).toContain("Updated");
    expect(render(proposal())).not.toContain("proposal-updated");
  });

  it("detects input and preview changes only while the proposal is still proposed", () => {
    const first = proposal();
    const previous = new Map([[first.id, proposalSnapshot(first)]]);
    expect(proposalsUpdatedSince(previous, [first])).toEqual([]);

    const amountChanged = proposal({
      input: { ...first.input, amount: 500 },
      preview: { ...first.preview!, title: "Add expense: ₹500.00" },
    });
    expect(proposalsUpdatedSince(previous, [amountChanged])).toEqual([first.id]);

    const previewChanged = proposal({
      preview: { ...first.preview!, lines: [...first.preview!.lines, "Note: Lunch"] },
    });
    expect(proposalsUpdatedSince(previous, [previewChanged])).toEqual([first.id]);

    expect(proposalsUpdatedSince(previous, [proposal({ status: "applied" })])).toEqual([]);
    expect(proposalsUpdatedSince(new Map(), [amountChanged])).toEqual([]);
  });
});
