import type { NextRequest } from "next/server";
import { applyAgentAction, getAgentActionRow } from "@/server/agent/actions";
import { AgentForbiddenError, AgentNotFoundError } from "@/server/agent/errors";
import { authenticateAgentRequest, isAgentEnabled, runAsAgentUser } from "@/server/agent/http-auth";
import {
  agentDisabledResponse,
  agentKillSwitchResponse,
  agentErrorResponse,
  jsonNoStore,
} from "@/server/agent/http";
import { assertToolScopes } from "@/server/agent/registry";
import { revalidateForTool } from "@/server/agent/revalidate";
import { getTool } from "@/server/agent/tools";
import { isAgentDisabled } from "@/server/agent/kill-switch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isAgentEnabled()) return agentDisabledResponse();
  if (isAgentDisabled()) return agentKillSwitchResponse();
  try {
    const auth = await authenticateAgentRequest(request);
    const { id } = await context.params;
    const action = await runAsAgentUser(auth, async () => {
      const row = await getAgentActionRow(id);
      if (!row) throw new AgentNotFoundError("That agent action no longer exists.");
      if (auth.kind === "token") {
        if (!auth.autoApply) {
          throw new AgentForbiddenError(
            "Apply needs a signed-in browser session or a token with auto-apply enabled.",
          );
        }
        if (!auth.tokenId || row.tokenId !== auth.tokenId) {
          throw new AgentForbiddenError("Tokens can only apply proposals they created themselves.");
        }
        const tool = getTool(row.tool);
        if (!tool) throw new AgentNotFoundError("That tool is no longer available.");
        if (tool.risk !== "write") {
          throw new AgentForbiddenError(
            "Tokens can only apply write tools; money actions always need a browser session.",
          );
        }
        assertToolScopes(tool, auth.scopes);
      }
      const applied = await applyAgentAction(id);
      revalidateForTool(applied.tool);
      return applied;
    });
    return jsonNoStore(action);
  } catch (error) {
    return agentErrorResponse(error);
  }
}
