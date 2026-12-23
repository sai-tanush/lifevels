import { systemSqlite } from "@/server/system/client";

export const AGENT_RUN_STATUSES = ["ok", "error", "refused", "capped"] as const;
export type AgentRunStatus = (typeof AGENT_RUN_STATUSES)[number];

export const AGENT_RUN_RETENTION_DAYS = 90;

/**
 * Metadata-only agent run record. There is deliberately no field for the
 * prompt, reply, tool arguments or tool results, and provider base URLs or
 * API keys are never accepted here.
 */
export type RecordAgentRunInput = {
  userId: string;
  provider: string;
  model?: string | null;
  status: AgentRunStatus | string;
  errorCode?: string | null;
  latencyMs?: number | null;
  toolNames?: readonly string[];
  tokensIn?: number | null;
  tokensOut?: number | null;
  autoApplied?: number | null;
  proposalsCreated?: number | null;
  proposalsConfirmed?: number | null;
  proposalsRejected?: number | null;
  proposalsUndone?: number | null;
  toolFailures?: readonly string[];
  guardHits?: readonly string[];
  dailyCap?: number | null;
  callsToday?: number | null;
  now?: Date;
};

export type AgentRunStoredRow = {
  id: string;
  userId: string;
  provider: string;
  model: string | null;
  status: AgentRunStatus;
  errorCode: string | null;
  latencyMs: number | null;
  toolNames: string[];
  tokensIn: number;
  tokensOut: number;
  autoApplied: boolean;
  autoAppliedCount: number;
  proposalsCreated: number;
  proposalsConfirmed: number;
  proposalsRejected: number;
  proposalsUndone: number;
  toolFailures: string[];
  guardHits: string[];
  dailyCap: number | null;
  callsToday: number | null;
  createdAt: Date;
};

const EXTRA_COLUMNS: ReadonlyArray<readonly [string, string]> = [
  ["auto_applied_count", "INTEGER NOT NULL DEFAULT 0"],
  ["proposals_created", "INTEGER NOT NULL DEFAULT 0"],
  ["proposals_confirmed", "INTEGER NOT NULL DEFAULT 0"],
  ["proposals_rejected", "INTEGER NOT NULL DEFAULT 0"],
  ["proposals_undone", "INTEGER NOT NULL DEFAULT 0"],
  ["tool_failures_json", "TEXT NOT NULL DEFAULT '[]'"],
  ["guard_hits_json", "TEXT NOT NULL DEFAULT '[]'"],
  ["daily_cap", "INTEGER"],
  ["calls_today", "INTEGER"],
];

let columnsReady = false;

/**
 * The phase-1 `agent_runs` table shipped without the integer proposal counters
 * and failure/guard metadata needed by the admin logs page. These additive
 * columns are created on demand without touching shared schema or migrations.
 */
export function ensureAgentRunColumns(): boolean {
  if (columnsReady) return true;
  try {
    const existing = new Set(
      (systemSqlite.prepare("PRAGMA table_info(agent_runs)").all() as Array<{ name: string }>).map(
        (column) => column.name,
      ),
    );
    if (existing.size === 0) return false;
    for (const [name, definition] of EXTRA_COLUMNS) {
      if (existing.has(name)) continue;
      systemSqlite.exec(`ALTER TABLE agent_runs ADD COLUMN ${name} ${definition}`);
    }
    columnsReady = true;
    return true;
  } catch (error) {
    console.error(
      "[admin] could not prepare agent_runs columns:",
      error instanceof Error ? error.message : String(error),
    );
    return false;
  }
}

function text(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, max);
}

function nonNegativeInt(value: unknown): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return Math.min(Math.trunc(parsed), 1_000_000_000);
}

function nullableNonNegativeInt(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.min(Math.trunc(parsed), 1_000_000_000);
}

function stringList(value: readonly string[] | undefined, maxItems = 50, maxLength = 80): string {
  if (!Array.isArray(value)) return "[]";
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim();
    if (!trimmed) continue;
    const key = trimmed.slice(0, maxLength);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(key);
    if (out.length >= maxItems) break;
  }
  return JSON.stringify(out);
}

function normalizeStatus(value: unknown): AgentRunStatus {
  return (AGENT_RUN_STATUSES as readonly string[]).includes(String(value))
    ? (value as AgentRunStatus)
    : "error";
}

/**
 * Writes one metadata-only run row. Never throws: callers can safely hook it
 * into chat, API and MCP entry points without risking the agent workflow.
 */
export function recordAgentRun(input: RecordAgentRunInput): boolean {
  try {
    if (!input || typeof input.userId !== "string" || !input.userId.trim()) return false;
    if (!ensureAgentRunColumns()) return false;
    const provider = text(input.provider, 40) ?? "unknown";
    const model = text(input.model, 120);
    const status = normalizeStatus(input.status);
    const errorCode = text(input.errorCode, 80);
    const latency =
      input.latencyMs === null || input.latencyMs === undefined
        ? null
        : Math.min(Math.max(0, Math.trunc(Number(input.latencyMs))), 86_400_000);
    const tokensIn = nonNegativeInt(input.tokensIn);
    const tokensOut = nonNegativeInt(input.tokensOut);
    const autoAppliedCount = nonNegativeInt(input.autoApplied);
    const proposalsCreated = nonNegativeInt(input.proposalsCreated);
    const proposalsConfirmed = nonNegativeInt(input.proposalsConfirmed);
    const proposalsRejected = nonNegativeInt(input.proposalsRejected);
    const proposalsUndone = nonNegativeInt(input.proposalsUndone);
    const now = input.now ?? new Date();
    const id = crypto.randomUUID();
    systemSqlite
      .prepare(
        `INSERT INTO agent_runs (
          id, user_id, provider, model, status, error_code, latency_ms,
          tool_names_json, tokens_in, tokens_out, auto_applied, created_at,
          auto_applied_count, proposals_created, proposals_confirmed,
          proposals_rejected, proposals_undone, tool_failures_json,
          guard_hits_json, daily_cap, calls_today
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        input.userId.trim().slice(0, 120),
        provider,
        model,
        status,
        errorCode,
        latency,
        stringList(input.toolNames),
        tokensIn,
        tokensOut,
        autoAppliedCount > 0 ? 1 : 0,
        now.getTime(),
        autoAppliedCount,
        proposalsCreated,
        proposalsConfirmed,
        proposalsRejected,
        proposalsUndone,
        stringList(input.toolFailures),
        stringList(input.guardHits, 20, 40),
        nullableNonNegativeInt(input.dailyCap),
        nullableNonNegativeInt(input.callsToday),
      );
    return true;
  } catch (error) {
    console.error(
      "[admin] failed to record agent run:",
      error instanceof Error ? error.message : String(error),
    );
    return false;
  }
}

/** Deletes agent run metadata older than the cutoff. Called by daily retention. */
export function purgeAgentRunsBefore(cutoff: Date): number {
  try {
    const result = systemSqlite
      .prepare("DELETE FROM agent_runs WHERE created_at < ?")
      .run(cutoff.getTime());
    return Number(result.changes ?? 0);
  } catch (error) {
    console.error(
      "[admin] failed to purge agent runs:",
      error instanceof Error ? error.message : String(error),
    );
    return 0;
  }
}
