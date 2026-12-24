import type { NextRequest } from "next/server";
import { z } from "zod";
import { AGENT_ACTION_STATUSES } from "@/server/db/schema";
import { executeToolRequest, listAgentActions } from "@/server/agent/actions";
import { AgentNotFoundError, ToolInputError } from "@/server/agent/errors";
import {
  authenticateAgentRequest,
  enforceProposalLimit,
  isAgentEnabled,
  runAsAgentUser,
} from "@/server/agent/http-auth";
import {
  agentDisabledResponse,
  agentKillSwitchResponse,
  agentErrorResponse,
  errorBody,
  jsonNoStore,
} from "@/server/agent/http";
import { assertToolScopes } from "@/server/agent/registry";
import { getTool } from "@/server/agent/tools";
import { isAgentDisabled } from "@/server/agent/kill-switch";
import { agentErrorCode, logAgentToolRun } from "@/server/agent/run-log";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const createBodySchema = z.object({
  tool: z.string().trim().min(1, "Name a tool."),
  input: z.unknown().optional(),
  requestText: z.string().max(20000).nullish(),
  force: z.boolean().optional(),
});

const listQuerySchema = z.object({
  status: z.enum(AGENT_ACTION_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export async function GET(request: NextRequest) {
  if (!isAgentEnabled()) return agentDisabledResponse();
  if (isAgentDisabled()) return agentKillSwitchResponse();
  try {
    const auth = await authenticateAgentRequest(request);
    const params = request.nextUrl.searchParams;
    const rawStatus = params.get("status")?.trim() || undefined;
    const rawLimit = params.get("limit")?.trim() || undefined;
    const rawOffset = params.get("offset")?.trim() || undefined;
    const parsed = listQuerySchema.safeParse({
      status: rawStatus,
      limit: rawLimit,
      offset: rawOffset,
    });
    if (!parsed.success) {
      throw new ToolInputError(friendlyValidationMessage(parsed.error, { fallback: "Check the query." }));
    }
    const result = await runAsAgentUser(auth, () =>
      listAgentActions({
        status: parsed.data.status,
        limit: parsed.data.limit,
        offset: parsed.data.offset,
      }),
    );
    return jsonNoStore(result);
  } catch (error) {
    return agentErrorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  if (!isAgentEnabled()) return agentDisabledResponse();
  if (isAgentDisabled()) return agentKillSwitchResponse();
  try {
    const auth = await authenticateAgentRequest(request);
    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonNoStore(errorBody("invalid_json", "Send a JSON object."), { status: 400 });
    }
    const parsed = createBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ToolInputError(friendlyValidationMessage(parsed.error, { fallback: "Check the request body." }));
    }
    return await runAsAgentUser(auth, async () => {
      const startedAt = Date.now();
      let toolName = parsed.data.tool.trim().slice(0, 80);
      try {
        const tool = getTool(parsed.data.tool);
        if (!tool) throw new AgentNotFoundError(`Unknown tool "${parsed.data.tool}".`);
        toolName = tool.name;
        assertToolScopes(tool, auth.scopes);
        if (tool.risk !== "read") enforceProposalLimit(auth);
        const outcome = await executeToolRequest({
          toolName: tool.name,
          rawInput: parsed.data.input ?? {},
          scopes: auth.scopes,
          source: "api",
          requestText: parsed.data.requestText ?? null,
          tokenId: auth.tokenId,
          force: parsed.data.force === true,
          autoApply: auth.kind === "token" && auth.autoApply,
        });
        if (outcome.kind === "duplicate") {
          await logAgentToolRun({
            userId: auth.userId,
            source: "api",
            toolName,
            startedAt,
            status: "refused",
            errorCode: "duplicate",
          });
          return jsonNoStore(
            {
              ...errorBody("duplicate", "A matching action was already proposed recently."),
              duplicateOf: outcome.duplicateOf,
            },
            { status: 409 },
          );
        }
        await logAgentToolRun({
          userId: auth.userId,
          source: "api",
          toolName,
          startedAt,
          status: "ok",
        });
        return jsonNoStore(outcome.action);
      } catch (error) {
        const code = agentErrorCode(error);
        const refused = [
          "tool_error",
          "invalid_input",
          "forbidden",
          "unauthorized",
          "not_found",
          "rate_limited",
          "conflict",
          "ambiguous",
        ].includes(code);
        await logAgentToolRun({
          userId: auth.userId,
          source: "api",
          toolName,
          startedAt,
          status: refused ? "refused" : "error",
          errorCode: code,
          toolFailed: true,
        });
        throw error;
      }
    });
  } catch (error) {
    return agentErrorResponse(error);
  }
}
