import crypto from "node:crypto";
import { and, count, desc, eq, gte, inArray, lt } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  agentActions,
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
import {
  assertToolScopes,
  type RegisteredTool,
} from "./registry";
import { getTool } from "./tools";

export const REQUEST_TEXT_MAX = 500;
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;
export const UNDO_WINDOW_MS = 24 * 60 * 60 * 1000;
export const PROPOSED_EXPIRY_MS = 24 * 60 * 60 * 1000;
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
      createdAt: values.now,
      appliedAt: values.appliedAt,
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
  /** Only pass true for a token created with auto-apply; money tools never auto-apply. */
  autoApply?: boolean;
  now?: Date;
};

export type ExecuteToolRequestResult =
  | { kind: "applied"; action: AgentActionView }
  | { kind: "proposed"; action: AgentActionView }
  | { kind: "duplicate"; duplicateOf: string; action: AgentActionView };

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
  const context = await getToolContext(now);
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
      result: run.result,
      status: "applied",
      fingerprint,
      undo: null,
      tokenId: options.tokenId ?? null,
      now,
      appliedAt: now,
    });
    return { kind: "applied", action: viewAgentAction(row, now) };
  }

  if (!options.force) {
    const db = await getDb();
    const cutoff = new Date(now.getTime() - DUPLICATE_WINDOW_MS);
    const existing = db
      .select()
      .from(agentActions)
      .where(
        and(
          eq(agentActions.fingerprint, fingerprint),
          inArray(agentActions.status, ["proposed", "applied"]),
          gte(agentActions.createdAt, cutoff),
        ),
      )
      .orderBy(desc(agentActions.createdAt))
      .limit(1)
      .get();
    if (existing) {
      return {
        kind: "duplicate",
        duplicateOf: existing.id,
        action: viewAgentAction(existing, now),
      };
    }
  }

  const preview = tool.preview
    ? await tool.preview(input, context)
    : {
        title: tool.description,
        lines: [],
        risk: tool.risk,
      };

  if (options.autoApply === true && tool.risk === "write") {
    const run = await tool.run(input, context);
    const row = await insertActionRow({
      source: options.source,
      requestText,
      tool: tool.name,
      input,
      preview,
      result: run.result,
      status: "applied",
      fingerprint,
      undo: run.undo,
      tokenId: options.tokenId ?? null,
      now,
      appliedAt: now,
    });
    return { kind: "applied", action: viewAgentAction(row, now) };
  }

  const row = await insertActionRow({
    source: options.source,
    requestText,
    tool: tool.name,
    input,
    preview,
    result: null,
    status: "proposed",
    fingerprint,
    undo: null,
    tokenId: options.tokenId ?? null,
    now,
    appliedAt: null,
  });
  return { kind: "proposed", action: viewAgentAction(row, now) };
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

async function markFailed(id: string, message: string, now: Date): Promise<void> {
  const db = await getDb();
  await db
    .update(agentActions)
    .set({ status: "failed", resultJson: { error: message }, appliedAt: now })
    .where(eq(agentActions.id, id));
}

/** Re-validates stored input against current state and runs the tool. */
export async function applyAgentAction(
  id: string,
  options: { now?: Date } = {},
): Promise<AgentActionView> {
  const now = options.now ?? new Date();
  const row = await getAgentActionRow(id);
  if (!row) throw new AgentNotFoundError("That agent action no longer exists.");
  if (row.status === "applied") {
    throw new AgentConflictError("This action was already applied.", "already_applied");
  }
  if (row.status !== "proposed") {
    throw new AgentConflictError(
      row.status === "expired"
        ? "This proposal has expired."
        : `This action is ${row.status} and cannot be applied.`,
    );
  }
  if (now.getTime() - row.createdAt.getTime() > PROPOSED_EXPIRY_MS) {
    const db = await getDb();
    await db.update(agentActions).set({ status: "expired" }).where(eq(agentActions.id, id));
    throw new AgentConflictError("This proposal has expired.", "expired");
  }
  const tool = getTool(row.tool);
  if (!tool) {
    await markFailed(id, `Tool "${row.tool}" is no longer available.`, now);
    throw new ToolError(`Tool "${row.tool}" is no longer available.`);
  }
  const parsed = tool.input.safeParse(row.inputJson);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? "The stored input is not valid.";
    await markFailed(id, message, now);
    throw new ToolError(`This proposal can't be applied: ${message}`);
  }
  const input = parsed.data as ToolInputRecord;
  const context = await getToolContext(now);
  try {
    const run = await tool.run(input, context);
    const db = await getDb();
    const [updated] = await db
      .update(agentActions)
      .set({
        status: "applied",
        resultJson: run.result,
        undoJson: run.undo ?? null,
        appliedAt: now,
      })
      .where(eq(agentActions.id, id))
      .returning();
    if (!updated) throw new AgentNotFoundError("That agent action no longer exists.");
    return viewAgentAction(updated, now);
  } catch (error) {
    if (error instanceof AmbiguousError || error instanceof ToolError) {
      await markFailed(id, error.message, now);
    }
    throw error;
  }
}

export async function rejectAgentAction(
  id: string,
  options: { now?: Date } = {},
): Promise<AgentActionView> {
  const now = options.now ?? new Date();
  const row = await getAgentActionRow(id);
  if (!row) throw new AgentNotFoundError("That agent action no longer exists.");
  if (row.status !== "proposed") {
    throw new AgentConflictError(
      row.status === "rejected"
        ? "This proposal was already rejected."
        : `This action is ${row.status} and cannot be rejected.`,
    );
  }
  const db = await getDb();
  const [updated] = await db
    .update(agentActions)
    .set({ status: "rejected" })
    .where(eq(agentActions.id, id))
    .returning();
  if (!updated) throw new AgentNotFoundError("That agent action no longer exists.");
  return viewAgentAction(updated, now);
}

export async function undoAgentAction(
  id: string,
  options: { now?: Date } = {},
): Promise<AgentActionView> {
  const now = options.now ?? new Date();
  const row = await getAgentActionRow(id);
  if (!row) throw new AgentNotFoundError("That agent action no longer exists.");
  if (row.status === "undone") {
    throw new AgentConflictError("This action was already undone.", "already_undone");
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
  const context = await getToolContext(now);
  await tool.undo(row.undoJson, context);
  const db = await getDb();
  const [updated] = await db
    .update(agentActions)
    .set({ status: "undone" })
    .where(eq(agentActions.id, id))
    .returning();
  if (!updated) throw new AgentNotFoundError("That agent action no longer exists.");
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

/** Daily per-user job: expire stale proposals and delete rows older than 90 days. */
export async function cleanupAgentActions(
  now: Date = new Date(),
): Promise<{ expired: number; deleted: number }> {
  const db = await getDb();
  const proposedCutoff = new Date(now.getTime() - PROPOSED_EXPIRY_MS);
  const retentionCutoff = new Date(now.getTime() - AGENT_ACTION_RETENTION_MS);
  const expiredResult = await db
    .update(agentActions)
    .set({ status: "expired" })
    .where(and(eq(agentActions.status, "proposed"), lt(agentActions.createdAt, proposedCutoff)));
  const deletedResult = await db
    .delete(agentActions)
    .where(lt(agentActions.createdAt, retentionCutoff));
  return {
    expired: Number(expiredResult.changes ?? 0),
    deleted: Number(deletedResult.changes ?? 0),
  };
}

