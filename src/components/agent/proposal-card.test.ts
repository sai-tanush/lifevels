import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { AgentProposalView } from "@/lib/agent-chat-types";
import { ProposalCard } from "./proposal-card";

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

function render(value: AgentProposalView): string {
  return renderToStaticMarkup(
    React.createElement(ProposalCard, { proposal: value, onUpdated: () => undefined }),
  );
}

describe("ProposalCard states", () => {
  it("shows a money proposal with distinct badge and action buttons", () => {
    const html = render(proposal());
    expect(html).toContain("Add expense: ₹450.00");
    expect(html).toContain("Money");
    expect(html).toContain('data-risk="money"');
    expect(html).toContain("Confirm");
    expect(html).toContain("Edit");
    expect(html).toContain("Reject");
    expect(html).toContain("Amount: ₹450.00");
  });

  it("shows applied with Undo when within the 24 hour window", () => {
    const html = render(
      proposal({ status: "applied", undoable: true, canUndo: true, appliedAt: "2027-06-01T10:01:00.000Z" }),
    );
    expect(html).toContain("Applied.");
    expect(html).toContain("Undo");
    expect(html).not.toContain(">Confirm<");
  });

  it("shows applied without Undo when undo is unavailable", () => {
    const html = render(proposal({ status: "applied", undoable: false, canUndo: false }));
    expect(html).toContain("Applied.");
    expect(html).not.toContain("Undo");
  });

  it("renders plain rejected, undone, expired and failed states", () => {
    expect(render(proposal({ status: "rejected" }))).toContain("Rejected. Nothing changed.");
    expect(render(proposal({ status: "undone" }))).toContain("Undone. The change was reversed.");
    expect(render(proposal({ status: "expired" }))).toContain("Expired. Ask again to make a new proposal.");
    const failed = render(
      proposal({ status: "failed", result: { error: "Account not found." } }),
    );
    expect(failed).toContain("Account not found.");
    expect(failed).not.toContain(">Confirm<");
  });
});
