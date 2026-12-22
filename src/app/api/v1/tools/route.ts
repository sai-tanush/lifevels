import type { NextRequest } from "next/server";
import { authenticateAgentRequest, isAgentEnabled } from "@/server/agent/http-auth";
import { agentDisabledResponse, agentErrorResponse, jsonNoStore } from "@/server/agent/http";
import { listToolsForScopes } from "@/server/agent/tools";
import { toolJsonSchema, toolRequiredScopes } from "@/server/agent/registry";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!isAgentEnabled()) return agentDisabledResponse();
  try {
    const auth = await authenticateAgentRequest(request);
    const tools = listToolsForScopes(auth.scopes).map((tool) => ({
      name: tool.name,
      description: tool.description,
      scope: tool.scope,
      scopes: toolRequiredScopes(tool),
      risk: tool.risk,
      inputSchema: toolJsonSchema(tool),
    }));
    return jsonNoStore({ tools });
  } catch (error) {
    return agentErrorResponse(error);
  }
}
