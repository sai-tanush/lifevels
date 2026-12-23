import { maskEmail } from "@/server/email/mask";
import { systemDb, systemSqlite } from "@/server/system/client";
import { users } from "@/server/system/schema";
import { ensureAgentRunColumns, type AgentRunStatus } from "./record";

export const AGENT_LOGS_PAGE_SIZE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

export type AgentLogsRange = "24h" | "7d" | "30d" | "90d" | "all";

export const AGENT_LOGS_RANGE_LABELS: Record<AgentLogsRange, string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  all: "All time",
};

export type AgentLogsFilters = {
  user?: string;
  model?: string;
  provider?: string;
  status?: string;
  errorCode?: string;
  range?: AgentLogsRange;
  cursor?: string | null;
  limit?: number;
};

export type AgentRunListRow = {
  id: string;
  userId: string;
  userLabel: string;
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
  createdAt: string;
};

export type AgentRunPage = {
  rows: AgentRunListRow[];
  nextCursor: string | null;
};

export type AgentLogsSummary = {
  runs24h: number;
  errors24h: number;
  refused24h: number;
  capped24h: number;
  errorRate: number;
  p50Latency: number | null;
  p95Latency: number | null;
  cappedUsers: number;
  autoApplied: number;
  confirmed: number;
  rejected: number;
  undone: number;
  proposalsCreated: number;
};

export type AgentLogsFilterOptions = {
  users: Array<{ id: string; label: string }>;
  models: string[];
  providers: string[];
  statuses: string[];
  errorCodes: string[];
};

export type AgentErrorBreakdownRow = { errorCode: string; count: number };

export type AgentModelBreakdownRow = {
  provider: string;
  model: string | null;
  runs: number;
  errors: number;
  refused: number;
  p50Latency: number | null;
  p95Latency: number | null;
  tokensIn: number;
  tokensOut: number;
};

export type AgentUserBreakdownRow = {
  userId: string;
  userLabel: string;
  runs: number;
  runsToday: number;
  errors: number;
  callsToday: number | null;
  dailyCap: number | null;
  lastRunAt: string | null;
  autoApplied: number;
  confirmed: number;
  rejected: number;
  undone: number;
};

export type AgentToolFailureRow = { tool: string; failures: number; runs: number };
export type AgentGuardHitRow = { hit: string; count: number };

type RawRunRow = {
  id: string;
  user_id: string;
  provider: string;
  model: string | null;
  status: string;
  error_code: string | null;
  latency_ms: number | null;
  tool_names_json: string;
  tokens_in: number;
  tokens_out: number;
  auto_applied: number;
  auto_applied_count: number | null;
  proposals_created: number | null;
  proposals_confirmed: number | null;
  proposals_rejected: number | null;
  proposals_undone: number | null;
  tool_failures_json: string | null;
  guard_hits_json: string | null;
  daily_cap: number | null;
  calls_today: number | null;
  created_at: number;
};

function parseStringList(json: string | null | undefined): string[] {
  if (!json) return [];
  try {
    const parsed = JSON.parse(json) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string");
  } catch {
    return [];
  }
}

function normalizeStatus(value: string): AgentRunStatus {
  if (value === "ok" || value === "error" || value === "refused" || value === "capped") {
    return value;
  }
  return "error";
}

function userLabelMap(): Map<string, string> {
  try {
    const rows = systemDb
      .select({ id: users.id, email: users.email, name: users.name })
      .from(users)
      .all();
    return new Map(
      rows.map((row) => [
        row.id,
        row.name?.trim() ? `${row.name.trim()} · ${maskEmail(row.email)}` : maskEmail(row.email),
      ]),
    );
  } catch {
    return new Map();
  }
}

function labelFor(userId: string, labels: Map<string, string>): string {
  return labels.get(userId) ?? `${userId.slice(0, 8)}…`;
}

function rangeStart(range: AgentLogsRange, now: Date): Date | null {
  const span: Record<Exclude<AgentLogsRange, "all">, number> = {
    "24h": DAY_MS,
    "7d": 7 * DAY_MS,
    "30d": 30 * DAY_MS,
    "90d": 90 * DAY_MS,
  };
  if (range === "all") return null;
  return new Date(now.getTime() - span[range]);
}

function normalizeRange(value: string | undefined): AgentLogsRange {
  return value === "24h" || value === "7d" || value === "30d" || value === "90d" || value === "all"
    ? value
    : "24h";
}

function parseCursor(cursor: string | null | undefined): { createdAt: number; id: string } | null {
  if (!cursor) return null;
  const separator = cursor.indexOf("_");
  if (separator <= 0) return null;
  const ms = Number(cursor.slice(0, separator));
  const id = cursor.slice(separator + 1);
  if (!Number.isSafeInteger(ms) || ms <= 0 || !id) return null;
  return { createdAt: ms, id };
}

export function encodeAgentRunCursor(row: Pick<AgentRunListRow, "id" | "createdAt">): string {
  return `${new Date(row.createdAt).getTime()}_${row.id}`;
}

function safeAll(sql: string, params: Array<string | number> = []): RawRunRow[] {
  try {
    if (!ensureAgentRunColumns()) return [];
    return systemSqlite.prepare(sql).all(...params) as RawRunRow[];
  } catch (error) {
    console.error(
      "[admin] failed to query agent runs:",
      error instanceof Error ? error.message : String(error),
    );
    return [];
  }
}

function toRow(raw: RawRunRow, labels: Map<string, string>): AgentRunListRow {
  return {
    id: raw.id,
    userId: raw.user_id,
    userLabel: labelFor(raw.user_id, labels),
    provider: raw.provider,
    model: raw.model,
    status: normalizeStatus(raw.status),
    errorCode: raw.error_code,
    latencyMs: raw.latency_ms,
    toolNames: parseStringList(raw.tool_names_json),
    tokensIn: Number(raw.tokens_in ?? 0),
    tokensOut: Number(raw.tokens_out ?? 0),
    autoApplied: Number(raw.auto_applied ?? 0) === 1 || Number(raw.auto_applied_count ?? 0) > 0,
    autoAppliedCount: Number(raw.auto_applied_count ?? 0),
    proposalsCreated: Number(raw.proposals_created ?? 0),
    proposalsConfirmed: Number(raw.proposals_confirmed ?? 0),
    proposalsRejected: Number(raw.proposals_rejected ?? 0),
    proposalsUndone: Number(raw.proposals_undone ?? 0),
    toolFailures: parseStringList(raw.tool_failures_json),
    guardHits: parseStringList(raw.guard_hits_json),
    dailyCap: raw.daily_cap,
    callsToday: raw.calls_today,
    createdAt: new Date(Number(raw.created_at)).toISOString(),
  };
}

function buildWhere(
  filters: AgentLogsFilters,
  now: Date,
  options: { includeCursor?: boolean; includeStatus?: boolean; includeErrorCode?: boolean } = {},
): { clause: string; params: Array<string | number>; range: AgentLogsRange } {
  const range = normalizeRange(filters.range);
  const start = rangeStart(range, now);
  const parts: string[] = [];
  const params: Array<string | number> = [];
  if (start) {
    parts.push("created_at >= ?");
    params.push(start.getTime());
  }
  if (filters.user) {
    parts.push("user_id = ?");
    params.push(filters.user);
  }
  if (filters.model !== undefined && filters.model !== "") {
    if (filters.model === "__none__") {
      parts.push("(model IS NULL OR model = '')");
    } else {
      parts.push("model = ?");
      params.push(filters.model);
    }
  }
  if (filters.provider) {
    parts.push("provider = ?");
    params.push(filters.provider);
  }
  if (options.includeStatus !== false && filters.status) {
    parts.push("status = ?");
    params.push(filters.status);
  }
  if (options.includeErrorCode !== false && filters.errorCode) {
    parts.push("error_code = ?");
    params.push(filters.errorCode);
  }
  if (options.includeCursor) {
    const cursor = parseCursor(filters.cursor);
    if (cursor) {
      parts.push("(created_at < ? OR (created_at = ? AND id < ?))");
      params.push(cursor.createdAt, cursor.createdAt, cursor.id);
    }
  }
  return { clause: parts.length > 0 ? `WHERE ${parts.join(" AND ")}` : "", params, range };
}

/** Cursor-paginated run list with the user/model/provider/status/error/range filters. */
export function queryAgentRuns(
  filters: AgentLogsFilters = {},
  now: Date = new Date(),
): AgentRunPage {
  const limit = Math.min(
    Math.max(Math.trunc(filters.limit ?? AGENT_LOGS_PAGE_SIZE), 1),
    AGENT_LOGS_PAGE_SIZE,
  );
  const where = buildWhere(filters, now, { includeCursor: true });
  const raw = safeAll(
    `SELECT * FROM agent_runs ${where.clause} ORDER BY created_at DESC, id DESC LIMIT ?`,
    [...where.params, limit + 1],
  );
  const labels = userLabelMap();
  const hasMore = raw.length > limit;
  const rows = (hasMore ? raw.slice(0, limit) : raw).map((row) => toRow(row, labels));
  return {
    rows,
    nextCursor: hasMore && rows.length > 0 ? encodeAgentRunCursor(rows[rows.length - 1]) : null,
  };
}

function filteredRaw(
  filters: AgentLogsFilters,
  now: Date,
  options: { includeStatus?: boolean; includeErrorCode?: boolean } = {},
): RawRunRow[] {
  const where = buildWhere(filters, now, options);
  return safeAll(
    `SELECT * FROM agent_runs ${where.clause} ORDER BY created_at DESC, id DESC LIMIT 10000`,
    where.params,
  );
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Math.round(sorted[index]);
}

export function getAgentLogsSummary(now: Date = new Date()): AgentLogsSummary {
  const cutoff = now.getTime() - DAY_MS;
  const rows = safeAll("SELECT * FROM agent_runs WHERE created_at >= ?", [cutoff]);
  const latencies = rows
    .map((row) => row.latency_ms)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
    .sort((a, b) => a - b);
  const errors24h = rows.filter((row) => normalizeStatus(row.status) === "error").length;
  const refused24h = rows.filter((row) => normalizeStatus(row.status) === "refused").length;
  const capped24h = rows.filter((row) => normalizeStatus(row.status) === "capped").length;
  const cappedUsers = new Set(
    rows.filter((row) => normalizeStatus(row.status) === "capped").map((row) => row.user_id),
  ).size;
  const latestPerUser = safeAll(
    `SELECT * FROM agent_runs r
     WHERE r.id = (
       SELECT r2.id FROM agent_runs r2
       WHERE r2.user_id = r.user_id
       ORDER BY r2.created_at DESC, r2.id DESC
       LIMIT 1
     )`,
  );
  const sum = (pick: (row: RawRunRow) => number | null | undefined): number =>
    latestPerUser.reduce((total, row) => total + Number(pick(row) ?? 0), 0);
  return {
    runs24h: rows.length,
    errors24h,
    refused24h,
    capped24h,
    errorRate: rows.length > 0 ? errors24h / rows.length : 0,
    p50Latency: percentile(latencies, 50),
    p95Latency: percentile(latencies, 95),
    cappedUsers,
    autoApplied: sum((row) => row.auto_applied_count),
    confirmed: sum((row) => row.proposals_confirmed),
    rejected: sum((row) => row.proposals_rejected),
    undone: sum((row) => row.proposals_undone),
    proposalsCreated: sum((row) => row.proposals_created),
  };
}

export function getAgentLogsFilterOptions(): AgentLogsFilterOptions {
  const rows = safeAll("SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT 5000");
  const models = new Set<string>();
  const providers = new Set<string>();
  const statuses = new Set<string>();
  const errorCodes = new Set<string>();
  for (const row of rows) {
    if (row.model) models.add(row.model);
    if (row.provider) providers.add(row.provider);
    statuses.add(normalizeStatus(row.status));
    if (row.error_code) errorCodes.add(row.error_code);
  }
  const labels = userLabelMap();
  const usersList = Array.from(labels.entries())
    .map(([id, label]) => ({ id, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
  return {
    users: usersList,
    models: Array.from(models).sort(),
    providers: Array.from(providers).sort(),
    statuses: Array.from(statuses).sort(),
    errorCodes: Array.from(errorCodes).sort(),
  };
}

export function getAgentErrorBreakdown(
  filters: AgentLogsFilters,
  now: Date = new Date(),
): AgentErrorBreakdownRow[] {
  const rows = filteredRaw(filters, now, { includeErrorCode: false });
  const counts = new Map<string, number>();
  for (const row of rows) {
    const status = normalizeStatus(row.status);
    if (!row.error_code && status === "ok") continue;
    const key = row.error_code ?? "(none)";
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .map(([errorCode, count]) => ({ errorCode, count }))
    .sort((a, b) => b.count - a.count || a.errorCode.localeCompare(b.errorCode));
}

export function getAgentModelBreakdown(
  filters: AgentLogsFilters,
  now: Date = new Date(),
): AgentModelBreakdownRow[] {
  const rows = filteredRaw(filters, now);
  const groups = new Map<string, RawRunRow[]>();
  for (const row of rows) {
    const key = `${row.provider}\u0000${row.model ?? ""}`;
    const list = groups.get(key);
    if (list) list.push(row);
    else groups.set(key, [row]);
  }
  return Array.from(groups.values())
    .map((groupRows) => {
      const first = groupRows[0];
      const latencies = groupRows
        .map((row) => row.latency_ms)
        .filter((value): value is number => typeof value === "number" && Number.isFinite(value))
        .sort((a, b) => a - b);
      return {
        provider: first.provider,
        model: first.model,
        runs: groupRows.length,
        errors: groupRows.filter((row) => normalizeStatus(row.status) === "error").length,
        refused: groupRows.filter((row) => normalizeStatus(row.status) === "refused").length,
        p50Latency: percentile(latencies, 50),
        p95Latency: percentile(latencies, 95),
        tokensIn: groupRows.reduce((total, row) => total + Number(row.tokens_in ?? 0), 0),
        tokensOut: groupRows.reduce((total, row) => total + Number(row.tokens_out ?? 0), 0),
      };
    })
    .sort((a, b) => b.runs - a.runs || a.provider.localeCompare(b.provider));
}

function startOfIstDay(now: Date): number {
  const date = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  return new Date(`${date}T00:00:00+05:30`).getTime();
}

export function getAgentUserBreakdown(
  filters: AgentLogsFilters,
  now: Date = new Date(),
): AgentUserBreakdownRow[] {
  const labels = userLabelMap();
  const rows = filteredRaw(filters, now, { includeStatus: false, includeErrorCode: false });
  const sinceToday = startOfIstDay(now);
  const byUser = new Map<string, RawRunRow[]>();
  for (const row of rows) {
    const list = byUser.get(row.user_id);
    if (list) list.push(row);
    else byUser.set(row.user_id, [row]);
  }
  const latest = safeAll(
    `SELECT * FROM agent_runs r
     WHERE r.id = (
       SELECT r2.id FROM agent_runs r2
       WHERE r2.user_id = r.user_id
       ORDER BY r2.created_at DESC, r2.id DESC
       LIMIT 1
     )`,
  );
  const latestByUser = new Map(latest.map((row) => [row.user_id, row]));
  const allToday = safeAll("SELECT * FROM agent_runs WHERE created_at >= ?", [sinceToday]);
  const todayByUser = new Map<string, number>();
  for (const row of allToday) {
    todayByUser.set(row.user_id, (todayByUser.get(row.user_id) ?? 0) + 1);
  }
  const userIds = new Set<string>([...byUser.keys(), ...latestByUser.keys()]);
  return Array.from(userIds)
    .map((userId) => {
      const groupRows = byUser.get(userId) ?? [];
      const latestRow = latestByUser.get(userId);
      return {
        userId,
        userLabel: labelFor(userId, labels),
        runs: groupRows.length,
        runsToday: todayByUser.get(userId) ?? 0,
        errors: groupRows.filter((row) => normalizeStatus(row.status) === "error").length,
        callsToday: latestRow?.calls_today ?? null,
        dailyCap: latestRow?.daily_cap ?? null,
        lastRunAt: latestRow ? new Date(Number(latestRow.created_at)).toISOString() : null,
        autoApplied: latestRow?.auto_applied_count ?? 0,
        confirmed: latestRow?.proposals_confirmed ?? 0,
        rejected: latestRow?.proposals_rejected ?? 0,
        undone: latestRow?.proposals_undone ?? 0,
      };
    })
    .sort((a, b) => {
      const aRatio = a.dailyCap ? (a.callsToday ?? 0) / a.dailyCap : -1;
      const bRatio = b.dailyCap ? (b.callsToday ?? 0) / b.dailyCap : -1;
      return bRatio - aRatio || b.runs - a.runs || a.userLabel.localeCompare(b.userLabel);
    });
}

export function getAgentToolFailureRanking(
  filters: AgentLogsFilters,
  now: Date = new Date(),
): AgentToolFailureRow[] {
  const rows = filteredRaw(filters, now);
  const failures = new Map<string, number>();
  const runs = new Map<string, number>();
  for (const row of rows) {
    for (const tool of parseStringList(row.tool_names_json)) {
      runs.set(tool, (runs.get(tool) ?? 0) + 1);
    }
    for (const tool of parseStringList(row.tool_failures_json)) {
      failures.set(tool, (failures.get(tool) ?? 0) + 1);
    }
  }
  return Array.from(failures.entries())
    .filter(([, count]) => count > 0)
    .map(([tool, count]) => ({ tool, failures: count, runs: runs.get(tool) ?? 0 }))
    .sort((a, b) => b.failures - a.failures || a.tool.localeCompare(b.tool));
}

const KNOWN_GUARD_HITS = ["plausibility_ask", "money_cap"] as const;

export function getAgentGuardHits(
  filters: AgentLogsFilters,
  now: Date = new Date(),
): AgentGuardHitRow[] {
  const rows = filteredRaw(filters, now);
  const counts = new Map<string, number>();
  for (const key of KNOWN_GUARD_HITS) counts.set(key, 0);
  for (const row of rows) {
    for (const hit of parseStringList(row.guard_hits_json)) {
      counts.set(hit, (counts.get(hit) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .map(([hit, count]) => ({ hit, count }))
    .sort((a, b) => b.count - a.count || a.hit.localeCompare(b.hit));
}

export function normalizeAgentLogsRange(value: string | undefined): AgentLogsRange {
  return normalizeRange(value);
}
