import type { NextRequest } from "next/server";
import { rejectAgentAction } from "@/server/agent/actions";
import { AgentForbiddenError } from "@/server/agent/errors";
import { authenticateAgentRequest, isAgentEnabled, runAsAgentUser } from "@/server/agent/http-auth";
import {
  agentDisabledResponse,
  agentKillSwitchResponse,
  agentErrorResponse,
  jsonNoStore,
} from "@/server/agent/http";
import { isAgentDisabled } from "@/server/agent/kill-switch";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  if (!isAgentEnabled()) return agentDisabledResponse();
  if (isAgentDisabled()) return agentKillSwitchResponse();
  try {
    const auth = await authenticateAgentRequest(request);
    if (auth.kind === "token") {
      throw new AgentForbiddenError("Only a signed-in browser session can reject proposals.");
    }
    const { id } = await context.params;
    const action = await runAsAgentUser(auth, () => rejectAgentAction(id));
    return jsonNoStore(action);
  } catch (error) {
    return agentErrorResponse(error);
  }
}
