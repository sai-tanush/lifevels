"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import type { AgentProposalView } from "@/lib/agent-chat-types";
import { ProposalCard } from "./proposal-card";

/** Proposal cards waiting for confirmation, shared by Settings → Agent and the panel. */
export function PendingProposals({ proposals }: { proposals: AgentProposalView[] }) {
  const router = useRouter();
  const [items, setItems] = React.useState(proposals);

  React.useEffect(() => {
    setItems(proposals);
  }, [proposals]);

  function handleUpdated(action: AgentProposalView) {
    setItems((current) => current.map((item) => (item.id === action.id ? action : item)));
    router.refresh();
  }

  if (items.length === 0) return null;
  return (
    <div className="space-y-2" data-testid="pending-proposals">
      {items.map((proposal) => (
        <ProposalCard key={proposal.id} proposal={proposal} onUpdated={handleUpdated} />
      ))}
    </div>
  );
}
