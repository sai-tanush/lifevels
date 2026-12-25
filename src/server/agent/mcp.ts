import { z } from "zod";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import {
  CallToolRequestSchema,
  ListToolsRequestSchema,
  type CallToolResult,
  type Tool,
  type ToolAnnotations,
} from "@modelcontextprotocol/sdk/types.js";
import {
  AgentConflictError,
  AgentForbiddenError,
  AgentNotFoundError,
  AgentRateLimitError,
  AgentUnauthorizedError,
  AmbiguousError,
  ToolError,
  ToolInputError,
} from "./errors";
import {
  PROPOSED_EXPIRY_MS,
  executeToolRequest,
  getAgentActionRow,
  listPendingAgentActions,
  viewAgentAction,
  type AgentActionView,
  type ExecuteToolRequestResult,
} from "./actions";
import { enforceProposalLimit, runAsAgentUser, type AgentAuth } from "./http-auth";
import { assertToolScopes, toolJsonSchema, type RegisteredTool, type ToolRisk } from "./registry";
import { wrapUntrustedData } from "./system-prompt";
import { getTool, listToolsForScopes } from "./tools";
import { AGENT_DISABLED_MESSAGE, isAgentDisabled } from "./kill-switch";
import { logAgentToolRun } from "./run-log";
import { friendlyValidationMessage } from "@/lib/validation-messages";

export const MCP_SERVER_NAME = "lifevels";
export const MCP_SERVER_VERSION = "0.1.0";
export const MCP_BODY_LIMIT_BYTES = 256 * 1024;

const MCP_INSTRUCTIONS = [
  "Lifevels tools read your planner data or propose changes.",
  "Write and money tools create proposals that wait for the user's confirmation in the Lifevels app; money tools always need approval and are never applied automatically.",
  "Use list_pending to see proposals from this token that are waiting, and get_action to check the status or result of one.",
  "Confirm, reject or undo in the Lifevels app.",
].join(" ");

/** Tools whose repeated calls do not add another change. */
const IDEMPOTENT_TOOLS = new Set(["complete_task", "reschedule_task", "log_habit"]);

const listPendingInputSchema = z.object({}).strict();
const getActionInputSchema = z.object({
  id: z.string().trim().min(1, "Name an action id.").max(100),
});

const listPendingTool: Tool = {
  name: "list_pending",
  description: "List proposals created by this token that are waiting for the user's confirmation.",
  inputSchema: z.toJSONSchema(listPendingInputSchema, {
    io: "input",
  }) as unknown as Tool["inputSchema"],
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

const getActionTool: Tool = {
  name: "get_action",
  description:
    "Get the status, preview and result of a proposal or applied action created by this token.",
  inputSchema: z.toJSONSchema(getActionInputSchema, {
    io: "input",
  }) as unknown as Tool["inputSchema"],
  annotations: {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  },
};

function annotationsFor(name: string, risk: ToolRisk): ToolAnnotations {
  const readOnly = risk === "read";
  return {
    readOnlyHint: readOnly,
    destructiveHint: false,
    ...(readOnly || IDEMPOTENT_TOOLS.has(name) ? { idempotentHint: true } : {}),
    openWorldHint: false,
  };
}

/** Registry tools filtered by the token's scopes, plus the two MCP-only tools. */
export function listMcpTools(scopes: readonly string[]): Tool[] {
  const registryTools: Tool[] = listToolsForScopes(scopes).map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: toolJsonSchema(tool) as unknown as Tool["inputSchema"],
    annotations: annotationsFor(tool.name, tool.risk),
  }));
  return [...registryTools, listPendingTool, getActionTool];
}

function neutralizeDataMarkup(value: string): string {
  return value.replace(/<\/data/gi, "&lt;/data").replace(/<data/gi, "&lt;data");
}

function previewTitle(action: Pick<AgentActionView, "tool" | "preview">): string {
  return neutralizeDataMarkup(action.preview?.title ?? action.tool);
}

function mcpDataResult(label: string, result: Record<string, unknown>): CallToolResult {
  return {
    content: [{ type: "text", text: wrapUntrustedData(label, result) }],
    structuredContent: result,
  };
}

function mcpErrorResult(message: string, extra?: Record<string, unknown>): CallToolResult {
  const data = extra ? { error: message, ...extra } : { error: message };
  return {
    isError: true,
    content: [{ type: "text", text: wrapUntrustedData("tool error", data) }],
    structuredContent: data,
  };
}

function mcpErrorFrom(error: unknown): CallToolResult {
  if (error instanceof AmbiguousError) {
    return mcpErrorResult(error.message, {
      status: "ambiguous",
      field: error.field,
      query: error.query,
      candidates: error.candidates,
    });
  }
  if (
    error instanceof ToolInputError ||
    error instanceof ToolError ||
    error instanceof AgentForbiddenError ||
    error instanceof AgentNotFoundError ||
    error instanceof AgentConflictError ||
    error instanceof AgentRateLimitError ||
    error instanceof AgentUnauthorizedError
  ) {
    return mcpErrorResult(error.message);
  }
  console.error(
    "[agent] mcp tool failed:",
    error instanceof Error ? error.message : "unknown error",
  );
  return mcpErrorResult("Something went wrong.");
}

function proposalResult(action: AgentActionView, appUrl: string): CallToolResult {
  const title = previewTitle(action);
  const text = [
    `Proposed: ${title}. It is not saved yet. Confirm it in Lifevels (${appUrl}/settings/agent or the Ask Lifevels panel).`,
    `Action id: ${action.id}`,
  ].join("\n");
  return {
    content: [{ type: "text", text }],
    structuredContent: {
      id: action.id,
      status: action.status === "applying" ? "applying" : "proposed",
      tool: action.tool,
      risk: action.risk,
      preview: action.preview,
    },
  };
}

function appliedResult(action: AgentActionView, appUrl: string): CallToolResult {
  const title = previewTitle(action);
  const hint = action.canUndo
    ? `Undo it in Lifevels within 24 hours (${appUrl}/settings/agent).`
    : `Review it in Lifevels (${appUrl}/settings/agent).`;
  const text = [`Applied: ${title}. It is saved now. ${hint}`, `Action id: ${action.id}`].join(
    "\n",
  );
  return {
    content: [{ type: "text", text }],
    structuredContent: {
      id: action.id,
      status: "applied",
      tool: action.tool,
      risk: action.risk,
      preview: action.preview,
      result: action.result,
    },
  };
}

function formatToolOutcome(
  tool: RegisteredTool,
  outcome: ExecuteToolRequestResult,
  appUrl: string,
): CallToolResult {
  if (tool.risk === "read") {
    return mcpDataResult(`tool result ${tool.name}`, outcome.action.result ?? {});
  }
  if (outcome.kind === "duplicate") {
    const action = outcome.action;
    if (action.status === "proposed" || action.status === "applying") {
      return proposalResult(action, appUrl);
    }
    if (action.status === "applied") return appliedResult(action, appUrl);
    return {
      content: [
        {
          type: "text",
          text: `A matching action already exists and is ${action.status}.\nAction id: ${action.id}`,
        },
      ],
      structuredContent: { id: action.id, status: action.status, tool: action.tool },
    };
  }
  if (outcome.kind === "applied") return appliedResult(outcome.action, appUrl);
  return proposalResult(outcome.action, appUrl);
}

function actionSummary(view: AgentActionView): Record<string, unknown> {
  return {
    id: view.id,
    source: view.source,
    tool: view.tool,
    risk: view.risk,
    status: view.status,
    input: view.input,
    preview: view.preview,
    result: view.result,
    createdAt: view.createdAt.toISOString(),
    appliedAt: view.appliedAt ? view.appliedAt.toISOString() : null,
    undoable: view.undoable,
    canUndo: view.canUndo,
  };
}

function pendingSummary(view: AgentActionView): Record<string, unknown> {
  return {
    id: view.id,
    tool: view.tool,
    risk: view.risk,
    status: view.status,
    input: view.input,
    preview: view.preview,
    createdAt: view.createdAt.toISOString(),
  };
}

function activeStatus(
  row: { status: AgentActionView["status"]; createdAt: Date },
  now: Date,
): AgentActionView["status"] {
  if (row.status === "proposed" && now.getTime() - row.createdAt.getTime() > PROPOSED_EXPIRY_MS) {
    return "expired";
  }
  return row.status;
}

export type McpToolCallOptions = {
  auth: AgentAuth;
  name: string;
  args: Record<string, unknown> | undefined;
  appUrl: string;
  now?: Date;
};

async function recordMcpRun(
  options: McpToolCallOptions,
  startedAt: number,
  status: "ok" | "error" | "refused",
  errorCode: string | null,
  toolFailed: boolean,
): Promise<void> {
  try {
    await runAsAgentUser(options.auth, () =>
      logAgentToolRun({
        userId: options.auth.userId,
        source: "mcp",
        toolName: options.name,
        startedAt,
        status,
        errorCode,
        toolFailed,
        now: options.now,
      }),
    );
  } catch {
    // Logging must never break MCP calls.
  }
}

/** Runs one MCP tools/call request against the same tool layer as /api/v1. */
export async function executeMcpToolCall(options: McpToolCallOptions): Promise<CallToolResult> {
  if (isAgentDisabled()) return mcpErrorResult(AGENT_DISABLED_MESSAGE);
  const startedAt = Date.now();
  try {
    const result = await executeMcpToolCallInner(options);
    const failed = result.isError === true;
    await recordMcpRun(
      options,
      startedAt,
      failed ? "refused" : "ok",
      failed ? "tool_error" : null,
      failed,
    );
    return result;
  } catch (error) {
    await recordMcpRun(options, startedAt, "error", "internal_error", true);
    throw error;
  }
}

async function executeMcpToolCallInner(options: McpToolCallOptions): Promise<CallToolResult> {
  const now = options.now ?? new Date();
  const { auth, name, appUrl } = options;
  const args = options.args ?? {};

  if (name === "list_pending") {
    const parsed = listPendingInputSchema.safeParse(args);
    if (!parsed.success) {
      return mcpErrorResult(friendlyValidationMessage(parsed.error, { fallback: "Check the tool input." }));
    }
    if (!auth.tokenId) return mcpDataResult("tool result list_pending", { count: 0, pending: [] });
    try {
      const pending = await runAsAgentUser(auth, () =>
        listPendingAgentActions({ tokenId: auth.tokenId ?? undefined, now }),
      );
      const result = { count: pending.length, pending: pending.map(pendingSummary) };
      return mcpDataResult("tool result list_pending", result);
    } catch (error) {
      return mcpErrorFrom(error);
    }
  }

  if (name === "get_action") {
    const parsed = getActionInputSchema.safeParse(args);
    if (!parsed.success) {
      return mcpErrorResult(friendlyValidationMessage(parsed.error, { fallback: "Check the tool input." }));
    }
    try {
      const action = await runAsAgentUser(auth, async () => {
        const row = await getAgentActionRow(parsed.data.id);
        if (!row || row.tokenId !== auth.tokenId) {
          throw new AgentNotFoundError("That action was not found.");
        }
        const view = viewAgentAction(row, now);
        return { ...view, status: activeStatus(row, now) };
      });
      return mcpDataResult("tool result get_action", { action: actionSummary(action) });
    } catch (error) {
      return mcpErrorFrom(error);
    }
  }

  const tool = getTool(name);
  if (!tool) return mcpErrorResult(`Unknown tool "${name}".`);
  try {
    assertToolScopes(tool, auth.scopes);
    if (tool.risk !== "read") enforceProposalLimit(auth, now);
    const outcome = await runAsAgentUser(auth, () =>
      executeToolRequest({
        toolName: tool.name,
        rawInput: args,
        scopes: auth.scopes,
        source: "mcp",
        requestText: null,
        tokenId: auth.tokenId,
        force: false,
        autoApply: auth.kind === "token" && auth.autoApply,
        now,
      }),
    );
    return formatToolOutcome(tool, outcome, appUrl);
  } catch (error) {
    return mcpErrorFrom(error);
  }
}

/** Fresh MCP server per stateless HTTP request, bound to one authenticated token. */
export function createLifevelsMcpServer(options: {
  auth: AgentAuth;
  appUrl: string;
  now?: Date;
}): Server {
  const server = new Server(
    { name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION },
    { capabilities: { tools: {} }, instructions: MCP_INSTRUCTIONS },
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => ({
    tools: listMcpTools(options.auth.scopes),
  }));
  server.setRequestHandler(CallToolRequestSchema, async (request) =>
    executeMcpToolCall({
      auth: options.auth,
      name: request.params.name,
      args: request.params.arguments,
      appUrl: options.appUrl,
      now: options.now,
    }),
  );
  return server;
}
