import { getDb } from "@/server/db/context";
import { agentActions } from "@/server/db/schema";
import { recordAgentRun, type AgentRunStatus } from "@/server/admin/agent/record";

export type AgentActionCounterSnapshot = {
  autoApplied: number;
  proposalsCreated: number;
  proposalsConfirmed: number;
  proposalsRejected: number;
  proposalsUndone: number;
};

const EMPTY_COUNTERS: AgentActionCounterSnapshot = {
  autoApplied: 0,
  proposalsCreated: 0,
  proposalsConfirmed: 0,
  proposalsRejected: 0,
  proposalsUndone: 0,
};

function isProposalPreview(value: unknown): boolean {
  return Boolean(
    value &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    typeof (value as { title?: unknown }).title === "string",
  );
}

/**
 * Derives proposal counters from the signed-in user's `agent_actions` rows at
 * write time. Read-tool rows have no preview title and are ignored.
 */
export async function collectAgentActionCounters(): Promise<AgentActionCounterSnapshot> {
  try {
    const db = await getDb();
    const rows = await db
      .select({
        status: agentActions.status,
        autoApplied: agentActions.autoApplied,
        previewJson: agentActions.previewJson,
      })
      .from(agentActions);
    const counters: AgentActionCounterSnapshot = { ...EMPTY_COUNTERS };
    for (const row of rows) {
      if (!isProposalPreview(row.previewJson)) continue;
      counters.proposalsCreated += 1;
      if (row.autoApplied) counters.autoApplied += 1;
      if (row.status === "applied" && !row.autoApplied) counters.proposalsConfirmed += 1;
      if (row.status === "rejected") counters.proposalsRejected += 1;
      if (row.status === "undone") counters.proposalsUndone += 1;
    }
    return counters;
  } catch {
    return { ...EMPTY_COUNTERS };
  }
}

export type AgentRunHookInput = {
  userId: string | null | undefined;
  provider: string;
  model?: string | null;
  status: AgentRunStatus;
  errorCode?: string | null;
  latencyMs: number;
  toolNames?: readonly string[];
  toolFailures?: readonly string[];
  guardHits?: readonly string[];
  tokensIn?: number;
  tokensOut?: number;
  dailyCap?: number | null;
  callsToday?: number | null;
  includeActionCounters?: boolean;
  now?: Date;
};

/**
 * Best-effort hook for chat, API and MCP entry points. Any logging failure is
 * swallowed so the agent workflow can never break because of run logging.
 */
export async function logAgentRunSafely(input: AgentRunHookInput): Promise<void> {
  try {
    if (!input.userId) return;
    const counters =
      input.includeActionCounters === false
        ? { ...EMPTY_COUNTERS }
        : await collectAgentActionCounters();
    recordAgentRun({
      userId: input.userId,
      provider: input.provider,
      model: input.model ?? null,
      status: input.status,
      errorCode: input.errorCode ?? null,
      latencyMs: input.latencyMs,
      toolNames: input.toolNames ?? [],
      toolFailures: input.toolFailures ?? [],
      guardHits: input.guardHits ?? [],
      tokensIn: input.tokensIn ?? 0,
      tokensOut: input.tokensOut ?? 0,
      autoApplied: counters.autoApplied,
      proposalsCreated: counters.proposalsCreated,
      proposalsConfirmed: counters.proposalsConfirmed,
      proposalsRejected: counters.proposalsRejected,
      proposalsUndone: counters.proposalsUndone,
      dailyCap: input.dailyCap ?? null,
      callsToday: input.callsToday ?? null,
      now: input.now,
    });
  } catch {
    // Logging must never break the agent.
  }
}

/** Maps an agent error class to a compact error code without storing messages. */
export function agentErrorCode(error: unknown): string {
  if (error && typeof error === "object") {
    const candidate = error as { code?: unknown; name?: unknown };
    if (typeof candidate.code === "string" && candidate.code.trim()) {
      return candidate.code.trim().slice(0, 80);
    }
    if (typeof candidate.name === "string" && candidate.name.trim()) {
      return candidate.name.trim().slice(0, 80);
    }
  }
  return "internal_error";
}

/** Records one `/api/v1` or MCP tool call. Callers must already be in the user DB scope. */
export async function logAgentToolRun(input: {
  userId: string;
  source: "api" | "mcp";
  toolName: string;
  startedAt: number;
  status: AgentRunStatus;
  errorCode?: string | null;
  toolFailed?: boolean;
  now?: Date;
}): Promise<void> {
  await logAgentRunSafely({
    userId: input.userId,
    provider: input.source,
    model: null,
    status: input.status,
    errorCode: input.errorCode ?? null,
    latencyMs: Date.now() - input.startedAt,
    toolNames: input.toolName ? [input.toolName] : [],
    toolFailures: input.toolFailed && input.toolName ? [input.toolName] : [],
    now: input.now,
  });
}
