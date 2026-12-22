import type { NextRequest } from "next/server";
import { getAgentAction } from "@/server/agent/actions";
import { authenticateAgentRequest, isAgentEnabled, runAsAgentUser } from "@/server/agent/http-auth";
import { agentDisabledResponse, agentErrorResponse, jsonNoStore } from "@/server/agent/http";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  if (!isAgentEnabled()) return agentDisabledResponse();
  try {
    const auth = await authenticateAgentRequest(request);
    const { id } = await context.params;
    const action = await runAsAgentUser(auth, () => getAgentAction(id));
    return jsonNoStore(action);
  } catch (error) {
    return agentErrorResponse(error);
  }
}
