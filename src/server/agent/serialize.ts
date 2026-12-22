import type { AgentProposalView } from "@/lib/agent-chat-types";
import type { AgentActionView } from "./actions";

export function serializeAgentAction(view: AgentActionView): AgentProposalView {
  return {
    id: view.id,
    tool: view.tool,
    risk: view.risk,
    status: view.status,
    requestText: view.requestText,
    input: view.input,
    preview: view.preview,
    result: view.result,
    createdAt: view.createdAt.toISOString(),
    appliedAt: view.appliedAt ? view.appliedAt.toISOString() : null,
    undoable: view.undoable,
    canUndo: view.canUndo,
    autoApplied: view.autoApplied,
    alertId: view.alertId,
  };
}
