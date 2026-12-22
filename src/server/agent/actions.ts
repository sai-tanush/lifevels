import crypto from "node:crypto";
import { and, count, desc, eq, gte, inArray, isNull, lt, or, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  agentActions,
  alertInbox,
  type AgentActionPreview,
  type AgentActionRow,
  type AgentActionSource,
  type AgentActionStatus,
} from "@/server/db/schema";
import {
  AgentConflictError,
  AgentNotFoundError,
  AmbiguousError,
  ToolError,
  ToolInputError,
} from "./errors";
import { getToolContext } from "./context";
import { assertToolScopes, type RegisteredTool, type ToolRunResult } from "./registry";
import { getTool } from "./tools";
import { isAgentAutoApplyToolName } from "@/lib/agent-auto-apply";
import { autoApplyCapReached } from "./auto-apply";

export const REQUEST_TEXT_MAX = 500;
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;
export const PROPOSED_EXPIRY_MS = 24 * 60 * 60 * 1000;
export const CLAIM_STALE_MS = 5 * 60 * 1000;
export const AGENT_ACTION_RETENTION_MS = 90 * 24 * 60 * 60 * 1000;

export type AgentActionView = {
  id: string;
  source: AgentActionSource;
  tool: string;
  risk: string | null;
  status: AgentActionStatus;
  requestText: string | null;
  input: Record<string, unknown>;
  preview: AgentActionPreview | null;
  result: Record<string, unknown> | null;
  tokenId: string | null;
  alertId: string | null;
  autoApplied: boolean;
  createdAt: Date;
  appliedAt: Date | null;
  undoable: boolean;
  canUndo: boolean;
};

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}

export function normalizeToolInput(input: unknown): string {
  return stableStringify(input ?? {});
}

/** sha256(tool + normalized input + user's local date). */
export function computeFingerprint(tool: string, input: unknown, localDate: string): string {
  return crypto
    .createHash("sha256")
    .update(`${tool}\n${normalizeToolInput(input)}\n${localDate}`)
    .digest("hex");
}

function previewFromRow(row: AgentActionRow): AgentActionPreview | null {
  const value = row.previewJson as AgentActionPreview | Record<string, never> | null;
  if (!value || typeof value !== "object" || !("title" in value)) return null;
  return value as AgentActionPreview;
}

function canUndoRow(row: AgentActionRow, now: Date): boolean {
  if (row.status !== "applied" || row.undoJson == null) return false;
  if (!row.appliedAt) return false;
  if (now.getTime() - row.appliedAt.getTime() > UNDO_WINDOW_MS) return false;
  const tool = getTool(row.tool);
  return Boolean(tool?.undo);
}

export function viewAgentAction(row: AgentActionRow, now: Date = new Date()): AgentActionView {
  const tool = getTool(row.tool);
  const undoable = canUndoRow(row, now);
  return {
    id: row.id,
    source: row.source,
    tool: row.tool,
    risk: tool?.risk ?? null,
    status: row.status,
    requestText: row.requestText,
    input: row.inputJson ?? {},
    preview: previewFromRow(row),
    result: row.resultJson ?? null,
    tokenId: row.tokenId,
    alertId: row.alertId,
    autoApplied: row.autoApplied,
    createdAt: row.createdAt,
    appliedAt: row.appliedAt,
    undoable,
    canUndo: undoable,
  };
}

function truncateRequestText(requestText: string | null | undefined): string | null {
  const trimmed = (requestText ?? "").trim();
  if (!trimmed) return null;
  return trimmed.slice(0, REQUEST_TEXT_MAX);
}

type ToolInputRecord = Record<string, unknown>;

function parseToolInput(tool: RegisteredTool, rawInput: unknown): ToolInputRecord {
  const parsed = tool.input.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw new ToolInputError(parsed.error.issues[0]?.message ?? "Check the tool input.");
  }
  return parsed.data as ToolInputRecord;
}

/** Only a count and tool name are kept for read tools; results stay out of the audit log. */
function summarizeReadResult(
  toolName: string,
  result: Record<string, unknown>,
): Record<string, unknown> {
  let count = 0;
  if (typeof result.count === "number") count = result.count;
  else {
    for (const value of Object.values(result)) {
      if (Array.isArray(value)) count += value.length;
    }
  }
  return { tool: toolName, count };
}

async function insertActionRow(values: {
  source: AgentActionSource;
  requestText: string | null;
  tool: string;
  input: Record<string, unknown>;
  preview: AgentActionPreview | null;
  result: Record<string, unknown> | null;
  status: AgentActionStatus;
  fingerprint: string;
  undo: unknown;
  tokenId: string | null;
  alertId: string | null;
  now: Date;
  appliedAt: Date | null;
}): Promise<AgentActionRow> {
  const db = await getDb();
  const [row] = await db
    .insert(agentActions)
    .values({
      source: values.source,
      requestText: values.requestText,
      tool: values.tool,
      inputJson: values.input,
      previewJson: values.preview ?? {},
      resultJson: values.result,
      status: values.status,
      fingerprint: values.fingerprint,
      undoJson: values.undo ?? null,
      tokenId: values.tokenId,
      alertId: values.alertId,
      autoApplied: false,
      createdAt: values.now,
      appliedAt: values.appliedAt,
      claimStartedAt: null,
    })
    .returning();
  if (!row) throw new Error("Could not save the agent action.");
  return row;
}

export type ExecuteToolRequestOptions = {
  toolName: string;
  rawInput: unknown;
  scopes: readonly string[];
  source: AgentActionSource;
  requestText?: string | null;
  tokenId?: string | null;
  force?: boolean;
  /** Only pass true for a token created with auto-apply or an allowed in-app auto-apply. */
  autoApply?: boolean;
  /** Set when the proposal came from a bank alert suggestion. */
  alertId?: string | null;
  now?: Date;
};

export type ExecuteToolRequestResult =
  | { kind: "applied"; action: AgentActionView }
  | { kind: "proposed"; action: AgentActionView }
  | { kind: "duplicate"; duplicateOf: string; action: AgentActionView };

type PrepareOutcome = { duplicate: AgentActionRow } | { created: AgentActionRow };

/**
 * The single entrypoint for proposing or executing a tool call. Scope checks,
 * validation, preview, fingerprinting and the proposal/apply split all live
 * here so HTTP routes and server actions cannot drift apart.
 */
export async function executeToolRequest(
  options: ExecuteToolRequestOptions,
): Promise<ExecuteToolRequestResult> {
  const tool = getTool(options.toolName);
  if (!tool) throw new AgentNotFoundError(`Unknown tool "${options.toolName}".`);
  assertToolScopes(tool, options.scopes);
  const input = parseToolInput(tool, options.rawInput);
  const now = options.now ?? new Date();
  const context = await getToolContext(now, options.scopes);
  const fingerprint = computeFingerprint(tool.name, input, context.today);
  const requestText = truncateRequestText(options.requestText);

  if (tool.risk === "read") {
    const run = await tool.run(input, context);
    const row = await insertActionRow({
      source: options.source,
      requestText,
      tool: tool.name,
      input,
      preview: null,
      result: summarizeReadResult(tool.name, run.result),
      status: "applied",
      fingerprint,
      undo: null,
      tokenId: options.tokenId ?? null,
      alertId: null,
      now,
      appliedAt: now,
    });
    const view = viewAgentAction(row, now);
    return { kind: "applied", action: { ...view, result: run.result } };
  }

  const preview = tool.preview
    ? await tool.preview(input, context)
    : {
        title: tool.description,
        lines: [],
        risk: tool.risk,
      };

  const db = await getDb();
  const cutoff = new Date(now.getTime() - DUPLICATE_WINDOW_MS);
  // Duplicate check and proposal insert are one synchronous transaction so two
  // concurrent calls with the same fingerprint cannot both create a proposal.
  const prepared = db.transaction((tx): PrepareOutcome => {
    if (!options.force) {
      const existing = tx
        .select()
        .from(agentActions)
        .where(
          and(
            eq(agentActions.fingerprint, fingerprint),
            inArray(agentActions.status, ["proposed", "applying", "applied"]),
            gte(agentActions.createdAt, cutoff),
          ),
        )
        .orderBy(desc(agentActions.createdAt))
        .limit(1)
        .get();
      if (existing) return { duplicate: existing };
    }
    const id = crypto.randomUUID();
    tx.insert(agentActions)
      .values({
        id,
        source: options.source,
        requestText,
        tool: tool.name,
        inputJson: input,
        previewJson: preview ?? {},
        resultJson: null,
        status: "proposed",
        fingerprint,
        undoJson: null,
        tokenId: options.tokenId ?? null,
        alertId: options.alertId ?? null,
        autoApplied: false,
        createdAt: now,
        appliedAt: null,
        claimStartedAt: null,
      })
      .run();
    const created = tx.select().from(agentActions).where(eq(agentActions.id, id)).get();
    if (!created) throw new Error("Could not save the agent action.");
    return { created };
  });

  if ("duplicate" in prepared) {
    return {
      kind: "duplicate",
      duplicateOf: prepared.duplicate.id,
      action: viewAgentAction(prepared.duplicate, now),
    };
  }

  const row = prepared.created;
  const autoApplyAllowed =
    options.autoApply === true && tool.risk === "write" && isAgentAutoApplyToolName(tool.name);
  if (!autoApplyAllowed || (await autoApplyCapReached({ today: context.today, timezone: context.timezone }))) {
    return { kind: "proposed", action: viewAgentAction(row, now) };
  }

  // Auto-apply: claim the proposal atomically before running the tool.
  const claim = await db
    .update(agentActions)
    .set({ status: "applying", claimStartedAt: now, autoApplied: true })
    .where(and(eq(agentActions.id, row.id), eq(agentActions.status, "proposed")))
    .run();
  if (claim.changes !== 1) {
    const current = await getAgentActionRow(row.id);
    if (current) {
      return {
        kind: "duplicate",
        duplicateOf: current.id,
        action: viewAgentAction(current, now),
      };
    }
    throw new AgentNotFoundError("That agent action no longer exists.");
  }

  let run: ToolRunResult;
  try {
    run = await tool.run(input, context);
  } catch (error) {
    if (error instanceof AmbiguousError || error instanceof ToolError) {
      await db
        .update(agentActions)
        .set({
          status: "failed",
          resultJson: { error: error.message },
          appliedAt: now,
          claimStartedAt: null,
        })
        .where(and(eq(agentActions.id, row.id), eq(agentActions.status, "applying")));
    } else {
      await db
        .update(agentActions)
        .set({ status: "proposed", appliedAt: null, claimStartedAt: null })
        .where(and(eq(agentActions.id, row.id), eq(agentActions.status, "applying")));
    }
    throw error;
  }

  const [appliedRow] = await db
    .update(agentActions)
    .set({
      status: "applied",
      resultJson: run.result,
      undoJson: run.undo ?? null,
      appliedAt: now,
      claimStartedAt: null,
    })
    .where(and(eq(agentActions.id, row.id), eq(agentActions.status, "applying")))
    .returning();
  if (!appliedRow) {
    throw new AgentConflictError("This action could not be recorded as applied.", "apply_failed");
  }
  return { kind: "applied", action: viewAgentAction(appliedRow, now) };
}

export type ListPendingAgentActionsOptions = {
  tokenId?: string;
  limit?: number;
  now?: Date;
};

/** Proposals still waiting for confirmation (not older than 24 hours). */
export async function listPendingAgentActions(
  options: ListPendingAgentActionsOptions = {},
): Promise<AgentActionView[]> {
  const now = options.now ?? new Date();
  const db = await getDb();
  const cutoff = new Date(now.getTime() - PROPOSED_EXPIRY_MS);
  const conditions = [eq(agentActions.status, "proposed"), gte(agentActions.createdAt, cutoff)];
  if (options.tokenId) conditions.push(eq(agentActions.tokenId, options.tokenId));
  const rows = await db
    .select()
    .from(agentActions)
    .where(and(...conditions))
    .orderBy(desc(agentActions.createdAt), desc(agentActions.id))
    .limit(Math.min(100, Math.max(1, options.limit ?? 50)));
  return rows.map((row) => viewAgentAction(row, now));
}

export async function countPendingAgentActions(now: Date = new Date()): Promise<number> {
  const db = await getDb();
  const cutoff = new Date(now.getTime() - PROPOSED_EXPIRY_MS);
  const [row] = await db
    .select({ value: count() })
    .from(agentActions)
    .where(and(eq(agentActions.status, "proposed"), gte(agentActions.createdAt, cutoff)));
  return Number(row?.value ?? 0);
}

export async function getAgentActionRow(id: string): Promise<AgentActionRow | null> {
  const db = await getDb();
  const [row] = await db.select().from(agentActions).where(eq(agentActions.id, id)).limit(1);
  return row ?? null;
}

export async function getAgentAction(id: string, now: Date = new Date()): Promise<AgentActionView> {
  const row = await getAgentActionRow(id);
  if (!row) throw new AgentNotFoundError("That agent action no longer exists.");
  return viewAgentAction(row, now);
}

function claimStarted(row: AgentActionRow): Date | null {
  return row.claimStartedAt ?? row.appliedAt ?? null;
}

function isStaleApplying(row: AgentActionRow, now: Date): boolean {
  const started = claimStarted(row);
  return !started || now.getTime() - started.getTime() > CLAIM_STALE_MS;
}

function applyConflict(row: AgentActionRow): AgentConflictError {
  if (row.status === "applied" || row.status === "applying") {
    return new AgentConflictError(
      row.status === "applying"
        ? "This action is already being applied."
        : "This action was already applied.",
      "already_applied",
    );
  }
  if (row.status === "expired") {
    return new AgentConflictError("This proposal has expired.", "expired");
  }
  if (row.status === "failed") {
    return new AgentConflictError("This action is failed and cannot be applied.", "failed");
  }
  return new AgentConflictError(`This action is ${row.status} and cannot be applied.`);
}

async function failClaim(
  id: string,
  message: string,
  now: Date,
  fromStatus: "applying" | "undoing" = "applying",
): Promise<void> {
  const db = await getDb();
  await db
    .update(agentActions)
    .set({
      status: "failed",
      resultJson: { error: message },
      appliedAt: now,
      claimStartedAt: null,
    })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, fromStatus)));
}

async function rollbackClaim(id: string): Promise<void> {
  const db = await getDb();
  await db
    .update(agentActions)
    .set({ status: "proposed", appliedAt: null, claimStartedAt: null })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, "applying")));
}

/** Atomically claims a proposal, re-validates stored input against current state and runs the tool. */
export async function applyAgentAction(
  id: string,
  options: { now?: Date } = {},
): Promise<AgentActionView> {
  const now = options.now ?? new Date();
  const db = await getDb();
  const row = await getAgentActionRow(id);
  if (!row) throw new AgentNotFoundError("That agent action no longer exists.");

  if (row.status === "applying") {
    if (isStaleApplying(row, now)) {
      const [failed] = await db
        .update(agentActions)
        .set({
          status: "failed",
          resultJson: { error: "Apply did not finish in time." },
          appliedAt: now,
          claimStartedAt: null,
        })
        .where(and(eq(agentActions.id, id), eq(agentActions.status, "applying")))
        .returning();
      if (failed) {
        throw new AgentConflictError(
          "This action did not finish in time and is now failed.",
          "failed",
        );
      }
      const current = await getAgentActionRow(id);
      if (!current) throw new AgentNotFoundError("That agent action no longer exists.");
      throw applyConflict(current);
    }
    throw new AgentConflictError("This action is already being applied.", "already_applied");
  }
  if (row.status !== "proposed") throw applyConflict(row);

  if (now.getTime() - row.createdAt.getTime() > PROPOSED_EXPIRY_MS) {
    await db
      .update(agentActions)
      .set({ status: "expired" })
      .where(and(eq(agentActions.id, id), eq(agentActions.status, "proposed")));
    throw new AgentConflictError("This proposal has expired.", "expired");
  }

  if (row.alertId) {
    const [alert] = await db
      .select({ status: alertInbox.status })
      .from(alertInbox)
      .where(eq(alertInbox.id, row.alertId))
      .limit(1);
    if (!alert || alert.status !== "pending") {
      throw new AgentConflictError("This alert was already handled.", "alert_handled");
    }
  }

  // Claim atomically before any tool code runs: only one apply can win.
  const [claimed] = await db
    .update(agentActions)
    .set({ status: "applying", claimStartedAt: now })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, "proposed")))
    .returning();
  if (!claimed) {
    const current = await getAgentActionRow(id);
    if (!current) throw new AgentNotFoundError("That agent action no longer exists.");
    throw applyConflict(current);
  }

  const tool = getTool(row.tool);
  if (!tool) {
    const message = `Tool "${row.tool}" is no longer available.`;
    await failClaim(id, message, now);
    throw new ToolError(message);
  }
  const parsed = tool.input.safeParse(row.inputJson);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "The stored input is not valid.";
    await failClaim(id, message, now);
    throw new ToolError(`This proposal can't be applied: ${message}`);
  }
  const input = parsed.data as ToolInputRecord;

  let context: Awaited<ReturnType<typeof getToolContext>>;
  try {
    context = await getToolContext(now);
  } catch (error) {
    await rollbackClaim(id);
    throw error;
  }

  let run: ToolRunResult;
  try {
    run = await tool.run(input, context);
  } catch (error) {
    if (error instanceof AmbiguousError || error instanceof ToolError) {
      await failClaim(id, error.message, now);
    } else {
      await rollbackClaim(id);
    }
    throw error;
  }

  const [updated] = await db
    .update(agentActions)
    .set({
      status: "applied",
      resultJson: run.result,
      undoJson: run.undo ?? null,
      appliedAt: now,
      claimStartedAt: null,
    })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, "applying")))
    .returning();
  if (!updated) {
    throw new AgentConflictError("This action could not be recorded as applied.", "apply_failed");
  }
  if (updated.alertId) {
    const transactionId = typeof run.result.id === "string" ? run.result.id : null;
    await db
      .update(alertInbox)
      .set({ status: "accepted", transactionId })
      .where(and(eq(alertInbox.id, updated.alertId), eq(alertInbox.status, "pending")));
  }
  return viewAgentAction(updated, now);
}

export async function rejectAgentAction(
  id: string,
  options: { now?: Date } = {},
): Promise<AgentActionView> {
  const now = options.now ?? new Date();
  const db = await getDb();
  const [updated] = await db
    .update(agentActions)
    .set({ status: "rejected" })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, "proposed")))
    .returning();
  if (updated) {
    if (updated.alertId) {
      await db
        .update(alertInbox)
        .set({ status: "ignored" })
        .where(and(eq(alertInbox.id, updated.alertId), eq(alertInbox.status, "pending")));
    }
    return viewAgentAction(updated, now);
  }
  const current = await getAgentActionRow(id);
  if (!current) throw new AgentNotFoundError("That agent action no longer exists.");
  if (current.status === "rejected") {
    throw new AgentConflictError("This proposal was already rejected.");
  }
  if (current.status === "expired") {
    throw new AgentConflictError("This proposal has expired.");
  }
  if (current.status === "applied" || current.status === "applying") {
    throw new AgentConflictError("This action was already applied.", "already_applied");
  }
  throw new AgentConflictError(`This action is ${current.status} and cannot be rejected.`);
}

export async function undoAgentAction(
  id: string,
  options: { now?: Date } = {},
): Promise<AgentActionView> {
  const now = options.now ?? new Date();
  const db = await getDb();
  const row = await getAgentActionRow(id);
  if (!row) throw new AgentNotFoundError("That agent action no longer exists.");
  if (row.status === "undone" || row.status === "undoing") {
    throw new AgentConflictError(
      row.status === "undoing"
        ? "This action is already being undone."
        : "This action was already undone.",
      "already_undone",
    );
  }
  if (row.status !== "applied") {
    throw new AgentConflictError("Only applied actions can be undone.");
  }
  if (!row.appliedAt || now.getTime() - row.appliedAt.getTime() > UNDO_WINDOW_MS) {
    throw new AgentConflictError("This action can no longer be undone.", "undo_window");
  }
  const tool = getTool(row.tool);
  if (!tool?.undo || row.undoJson == null) {
    throw new AgentConflictError("This action can't be undone.", "not_undoable");
  }

  // Claim before running the inverse so a second undo cannot run it twice.
  const [claimed] = await db
    .update(agentActions)
    .set({ status: "undoing", claimStartedAt: now })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, "applied")))
    .returning();
  if (!claimed) {
    const current = await getAgentActionRow(id);
    if (!current) throw new AgentNotFoundError("That agent action no longer exists.");
    if (current.status === "undone" || current.status === "undoing") {
      throw new AgentConflictError(
        current.status === "undoing"
          ? "This action is already being undone."
          : "This action was already undone.",
        "already_undone",
      );
    }
    throw new AgentConflictError("Only applied actions can be undone.");
  }

  try {
    const context = await getToolContext(now);
    await tool.undo(row.undoJson, context);
  } catch (error) {
    await db
      .update(agentActions)
      .set({ status: "applied", claimStartedAt: null })
      .where(and(eq(agentActions.id, id), eq(agentActions.status, "undoing")));
    throw error;
  }

  const [updated] = await db
    .update(agentActions)
    .set({ status: "undone", claimStartedAt: null })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, "undoing")))
    .returning();
  if (!updated) {
    throw new AgentConflictError("This action could not be recorded as undone.", "undo_failed");
  }
  return viewAgentAction(updated, now);
}

export type ListAgentActionsOptions = {
  status?: AgentActionStatus;
  limit?: number;
  offset?: number;
  now?: Date;
};

export async function listAgentActions(options: ListAgentActionsOptions = {}): Promise<{
  actions: AgentActionView[];
  total: number;
  nextOffset: number | null;
}> {
  const db = await getDb();
  const now = options.now ?? new Date();
  const limit = Math.min(100, Math.max(1, options.limit ?? 20));
  const offset = Math.max(0, options.offset ?? 0);
  const where = options.status ? eq(agentActions.status, options.status) : undefined;
  const rows = await db
    .select()
    .from(agentActions)
    .where(where)
    .orderBy(desc(agentActions.createdAt), desc(agentActions.id))
    .limit(limit)
    .offset(offset);
  const total = Number(
    (await db.select({ value: count() }).from(agentActions).where(where))[0]?.value ?? 0,
  );
  const nextOffset = offset + rows.length < total ? offset + rows.length : null;
  return {
    actions: rows.map((row) => viewAgentAction(row, now)),
    total,
    nextOffset,
  };
}

/** Daily per-user job: expire stale proposals, fail stuck applies and delete rows older than 90 days. */
export async function cleanupAgentActions(
  now: Date = new Date(),
): Promise<{ expired: number; deleted: number }> {
  const db = await getDb();
  const proposedCutoff = new Date(now.getTime() - PROPOSED_EXPIRY_MS);
  const staleCutoff = new Date(now.getTime() - CLAIM_STALE_MS);
  const retentionCutoff = new Date(now.getTime() - AGENT_ACTION_RETENTION_MS);
  const expiredResult = await db
    .update(agentActions)
    .set({ status: "expired" })
    .where(and(eq(agentActions.status, "proposed"), lt(agentActions.createdAt, proposedCutoff)));
  await db
    .update(agentActions)
    .set({
      status: "failed",
      resultJson: { error: "Apply did not finish in time." },
      appliedAt: now,
      claimStartedAt: null,
    })
    .where(
      and(
        eq(agentActions.status, "applying"),
        or(
          and(isNull(agentActions.claimStartedAt), isNull(agentActions.appliedAt)),
          lt(
            sql`coalesce(${agentActions.claimStartedAt}, ${agentActions.appliedAt})`,
            staleCutoff.getTime(),
          ),
        ),
      ),
    );
  const deletedResult = await db
    .delete(agentActions)
    .where(lt(agentActions.createdAt, retentionCutoff));
  return {
    expired: Number(expiredResult.changes ?? 0),
    deleted: Number(deletedResult.changes ?? 0),
  };
}
