import { z } from "zod";
import { AgentForbiddenError } from "./errors";
import {
  AGENT_ACCESS_LEVELS,
  AGENT_AREAS,
  AGENT_SCOPE_LABELS,
  AGENT_SCOPES,
  isAgentScope,
  type AgentAccessLevel,
  type AgentArea,
  type AgentScope,
} from "@/lib/agent-scopes";

export {
  AGENT_ACCESS_LEVELS,
  AGENT_AREAS,
  AGENT_SCOPE_LABELS,
  AGENT_SCOPES,
  isAgentScope,
  type AgentAccessLevel,
  type AgentArea,
  type AgentScope,
};

export type ToolRisk = "read" | "write" | "money";

export type ToolPreview = {
  title: string;
  lines: string[];
  risk: ToolRisk;
  /** Slots that were filled with a safe assumption (e.g. ["category"]). */
  assumed?: string[];
  /** Server-corrected fields (e.g. ["direction"]). */
  corrected?: string[];
};

export type ToolContext = {
  now: Date;
  timezone: string;
  today: string;
  /** Scopes granted to the caller (used by tools like list_today that filter sections). */
  scopes?: readonly string[];
  /** Slots assumed by chat guards (e.g. ["category"]) so previews can label them. */
  assumptions?: readonly string[];
};

export type ToolRunResult = {
  result: Record<string, unknown>;
  undo?: unknown;
};

export type ToolDefinition<I> = {
  name: string;
  description: string;
  scope: AgentScope | AgentScope[];
  risk: ToolRisk;
  /** Chat-only helper tools (ask_user, update_proposal) are never exposed over /api/v1 or MCP. */
  chatOnly?: boolean;
  input: z.ZodType<I>;
  preview?: (input: I, context: ToolContext) => Promise<ToolPreview>;
  run: (input: I, context: ToolContext) => Promise<ToolRunResult>;
  undo?: (undoData: unknown, context: ToolContext) => Promise<void>;
};

/** Existential tool shape stored in the registry (each tool keeps its own input type). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- parsed by its own zod schema before calling run/undo
export type RegisteredTool = ToolDefinition<any>;

export function defineTool<I>(definition: ToolDefinition<I>): RegisteredTool {
  return definition;
}

export function toolRequiredScopes(tool: Pick<RegisteredTool, "scope">): AgentScope[] {
  return Array.isArray(tool.scope) ? [...tool.scope] : [tool.scope];
}

/**
 * A tool with several scopes needs any one of them (list_today filters its
 * sections by what is granted); single-scope tools need that one scope.
 */
export function missingToolScopes(
  tool: Pick<RegisteredTool, "scope">,
  granted: readonly string[],
): AgentScope[] {
  const have = new Set(granted);
  const required = toolRequiredScopes(tool);
  return required.some((scope) => have.has(scope)) ? [] : required;
}

/** The one scope check every route and tool call uses. */
export function assertToolScopes(
  tool: Pick<RegisteredTool, "name" | "scope">,
  granted: readonly string[],
): void {
  const missing = missingToolScopes(tool, granted);
  if (missing.length > 0) {
    throw new AgentForbiddenError(
      `This token is missing the ${missing.join(", ")} scope${missing.length === 1 ? "" : "s"} needed for ${tool.name}.`,
    );
  }
}

export function toolAllowsScopes(
  tool: Pick<RegisteredTool, "scope">,
  granted: readonly string[],
): boolean {
  return missingToolScopes(tool, granted).length === 0;
}

export function toolJsonSchema(tool: Pick<RegisteredTool, "input">): Record<string, unknown> {
  try {
    const schema = { ...(z.toJSONSchema(tool.input, { io: "input" }) as Record<string, unknown>) };
    delete schema.$schema;
    return schema;
  } catch {
    return { type: "object" };
  }
}

export const ALL_AGENT_SCOPES: readonly AgentScope[] = AGENT_SCOPES;
