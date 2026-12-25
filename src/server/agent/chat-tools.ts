import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { friendlyValidationMessage } from "@/lib/validation-messages";
import { agentActions, type AgentMessageMeta } from "@/server/db/schema";
import { AGENT_CONVERSATION_HISTORY, loadAgentMessages, type AgentAsk } from "./messages";
import {
  PROPOSED_EXPIRY_MS,
  computeFingerprint,
  getAgentActionRow,
} from "./actions";
import { getToolContext } from "./context";
import { normalizeToolInputForTool } from "./normalize";
import { canonicalizeToolDates, extractDatesFromText } from "./dates";
import {
  accountEvidencedInText,
  chooseCategoryForText,
  contradictsCategory,
  hasAmbiguousMoneyAmount,
  moneyIntentText,
  textMentionsAmount,
  userWordsEvidence,
} from "./evidence";
import { listAccounts } from "@/server/services/accounts";
import { listCategories, listTransactions } from "@/server/services/finance";
import type { ISODate } from "@/lib/dates";
import { ALL_AGENT_SCOPES, type ToolPreview } from "./registry";
import { getTool } from "./tools";

export const ASK_QUESTION_MAX = 200;
export const ASK_OPTIONS_MIN = 2;
export const ASK_OPTIONS_MAX = 5;
export const ASK_OPTION_MAX = 60;
export const ASK_FIELD_MAX = 40;
export const ASK_MAX_PER_MESSAGE = 3;

export type { AgentAsk };

export function sanitizePlainText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/<[^>]*>/g, " ")
    .replace(/[<>]/g, "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLength)
    .trim();
}

export type ParseAskResult =
  | { ok: true; ask: AgentAsk }
  | { ok: false; error: string };

/** Validates and sanitises one ask_user call. Plain text only. */
export function parseAskUserArgs(raw: unknown): ParseAskResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Ask one short question." };
  }
  const args = raw as Record<string, unknown>;
  if (typeof args.question !== "string" || !args.question.trim()) {
    return { ok: false, error: "Ask one short question." };
  }
  if (args.question.trim().length > ASK_QUESTION_MAX) {
    return { ok: false, error: `Keep the question under ${ASK_QUESTION_MAX} characters.` };
  }
  const question = sanitizePlainText(args.question, ASK_QUESTION_MAX);
  if (!question) return { ok: false, error: "Ask one short question." };

  const ask: AgentAsk = { question, options: [] };

  if (args.options !== undefined && args.options !== null) {
    if (!Array.isArray(args.options)) {
      return { ok: false, error: "Options must be a list of 2 to 5 short strings." };
    }
    const options: string[] = [];
    for (const entry of args.options) {
      const option = sanitizePlainText(entry, ASK_OPTION_MAX);
      if (option && !options.includes(option)) options.push(option);
    }
    if (args.options.length < ASK_OPTIONS_MIN || options.length < ASK_OPTIONS_MIN) {
      return { ok: false, error: "Give 2 to 5 short options, or leave options out." };
    }
    ask.options = options.slice(0, ASK_OPTIONS_MAX);
  }

  if (args.field !== undefined && args.field !== null) {
    const field = sanitizePlainText(args.field, ASK_FIELD_MAX);
    if (field) ask.field = field;
  }
  return { ok: true, ask };
}

export type MergedAsks = {
  asks: AgentAsk[];
  dropped: number;
};

/** Merges several ask_user calls from one step, keeping at most three questions. */
export function mergeAsks(asks: readonly AgentAsk[]): MergedAsks {
  const unique: AgentAsk[] = [];
  for (const ask of asks) {
    if (unique.some((existing) => existing.question === ask.question)) continue;
    unique.push(ask);
  }
  return {
    asks: unique.slice(0, ASK_MAX_PER_MESSAGE),
    dropped: Math.max(0, unique.length - ASK_MAX_PER_MESSAGE),
  };
}

/** Assistant message text for one or more structured questions (plain text). */
export function formatAsksMessage(asks: readonly AgentAsk[]): string {
  return asks
    .map((ask) =>
      ask.options.length > 0
        ? `${ask.question}\nOptions: ${ask.options.join(", ")}`
        : ask.question,
    )
    .join("\n");
}

export function asksMeta(asks: readonly AgentAsk[], requestText?: string): AgentMessageMeta {
  const meta: AgentMessageMeta = {
    asks: asks.map((ask) => ({
      question: ask.question,
      ...(ask.options.length > 0 ? { options: ask.options } : {}),
      ...(ask.field ? { field: ask.field } : {}),
    })),
  };
  const request = (requestText ?? "").trim();
  if (request) {
    meta.pending = {
      request: request.slice(0, 1000),
      missing: asks.map((ask) => (ask.field ?? ask.question).slice(0, 80)).slice(0, 3),
    };
  }
  return meta;
}

export type UpdateProposalResult =
  | {
      ok: true;
      id: string;
      tool: string;
      input: Record<string, unknown>;
      preview: ToolPreview;
    }
  | { ok: false; error: string };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * Edits the input of a `proposed` action created by this chat conversation,
 * re-validates with the tool schema, recomputes its preview and fingerprint.
 * Never applies or rejects anything.
 */
export async function updateProposalForConversation(options: {
  id: unknown;
  changes: unknown;
  conversationId: string;
  now: Date;
  /** Proposal ids created earlier in the current turn (not yet saved on a message). */
  turnProposalIds?: readonly string[];
}): Promise<UpdateProposalResult> {
  const id = typeof options.id === "string" ? options.id.trim() : "";
  if (!id) return { ok: false, error: "Give the proposal id to update." };
  if (!isPlainObject(options.changes)) {
    return { ok: false, error: "Give the changes as an object." };
  }
  if (Object.keys(options.changes).length === 0) {
    return { ok: false, error: "Say what to change on the proposal." };
  }

  const row = await getAgentActionRow(id);
  if (!row) return { ok: false, error: "No proposal with that id in this chat." };
  if (row.source !== "chat" || row.tokenId) {
    return { ok: false, error: "Only proposals created in this chat can be updated." };
  }

  const history = await loadAgentMessages(options.conversationId, AGENT_CONVERSATION_HISTORY);
  const belongedToConversation =
    history.some((message) => message.proposalIdsJson.includes(id)) ||
    Boolean(options.turnProposalIds?.includes(id));
  if (!belongedToConversation) {
    return { ok: false, error: "That proposal belongs to a different chat." };
  }

  if (row.status !== "proposed") {
    if (row.status === "applied" || row.status === "applying") {
      return { ok: false, error: "That proposal was already applied and can't be changed." };
    }
    if (row.status === "rejected") {
      return { ok: false, error: "That proposal was rejected and can't be changed." };
    }
    if (row.status === "expired") {
      return { ok: false, error: "That proposal has expired." };
    }
    if (row.status === "undone") {
      return { ok: false, error: "That proposal was already undone and can't be changed." };
    }
    return { ok: false, error: `That proposal is ${row.status} and can't be changed.` };
  }
  if (options.now.getTime() - row.createdAt.getTime() > PROPOSED_EXPIRY_MS) {
    const db = await getDb();
    await db
      .update(agentActions)
      .set({ status: "expired" })
      .where(and(eq(agentActions.id, id), eq(agentActions.status, "proposed")));
    return { ok: false, error: "That proposal has expired." };
  }

  const tool = getTool(row.tool);
  if (!tool || tool.chatOnly) {
    return { ok: false, error: "That proposal can't be updated." };
  }

  const effectiveChanges: Record<string, unknown> = { ...options.changes };
  const existingSets = (row.inputJson as { sets?: unknown }).sets;
  if (
    tool.name === "log_workout" &&
    Array.isArray(effectiveChanges.sets) &&
    effectiveChanges.sets.length === 1 &&
    Array.isArray(existingSets) &&
    existingSets.length > 1
  ) {
    effectiveChanges.sets = Array.from({ length: existingSets.length }, () => ({
      ...(effectiveChanges.sets as Array<Record<string, unknown>>)[0],
    }));
  }
  let normalized: Record<string, unknown>;
  try {
    normalized = await normalizeToolInputForTool(tool.name, {
      ...row.inputJson,
      ...effectiveChanges,
    });
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : "Check the change.",
    };
  }
  const parsed = tool.input.safeParse(normalized);
  if (!parsed.success) {
    return {
      ok: false,
      error: `Check the change: ${friendlyValidationMessage(parsed.error, { fallback: "invalid input" })}`,
    };
  }
  const context = await getToolContext(options.now, ALL_AGENT_SCOPES);
  const data = canonicalizeToolDates(tool.name, parsed.data as Record<string, unknown>, context.today);
  const previousPreview =
    row.previewJson && typeof row.previewJson === "object"
      ? (row.previewJson as { assumed?: unknown })
      : {};
  const previousAssumed = Array.isArray(previousPreview.assumed)
    ? previousPreview.assumed.filter((value): value is string => typeof value === "string")
    : [];
  const assumptions: string[] = [];

  const latestUserText =
    [...history].reverse().find((message) => message.role === "user")?.content ?? "";
  if (latestUserText) {
    const taskIntent = tool.name === "add_task" || tool.name === "reschedule_task";
    const moneyIntent = tool.name === "add_expense" || tool.name === "add_income";
    const userDates = extractDatesFromText(latestUserText, context.today, {
      taskIntent,
      ...(moneyIntent ? { dateIntent: "past" as const } : {}),
    });
    if (taskIntent && "dueDate" in effectiveChanges && userDates.length === 1) {
      (data as Record<string, unknown>).dueDate = userDates[0] as ISODate;
    }
    if (moneyIntent && "date" in effectiveChanges && userDates.length === 1) {
      (data as Record<string, unknown>).date = userDates[0] as ISODate;
    }
    if (tool.name === "add_task" && "title" in effectiveChanges) {
      const title = String(data.title ?? "");
      const evidence = userWordsEvidence(title, latestUserText);
      if (!evidence.valid) {
        return {
          ok: false,
          error: "The new task title was not in the user's words. Ask the user with ask_user.",
        };
      }
    }
    if (
      (tool.name === "add_expense" || tool.name === "add_income") &&
      "note" in effectiveChanges
    ) {
      const note = String(data.note ?? "");
      if (note.trim()) {
        const evidence = userWordsEvidence(note, latestUserText);
        if (!evidence.valid) {
          if (evidence.filtered) (data as Record<string, unknown>).note = evidence.filtered;
          else return {
            ok: false,
            error: "The new note was not in the user's words. Ask the user with ask_user.",
          };
        }
      }
    }
    if ((tool.name === "add_journal" || tool.name === "add_win") && "text" in effectiveChanges) {
      const evidence = userWordsEvidence(String(data.text ?? ""), latestUserText);
      if (!evidence.valid) {
        return {
          ok: false,
          error: "The new text was not in the user's words. Ask the user with ask_user.",
        };
      }
    }
    if (tool.name === "add_expense" || tool.name === "add_income") {
      if ("amount" in options.changes) {
        if (hasAmbiguousMoneyAmount(latestUserText)) {
          return { ok: false, error: "The message lists more than one amount. Call ask_user." };
        }
        if (!textMentionsAmount(latestUserText, Number(data.amount))) {
          return {
            ok: false,
            error: "The new amount was not in the user's message. Ask the user with ask_user.",
          };
        }
      }
      const categoryText = moneyIntentText(tool.name, latestUserText);
      if (contradictsCategory(latestUserText)) {
        return {
          ok: false,
          error: "The user contradicted a category. Ask the user with ask_user.",
        };
      }
      if ("category" in options.changes) {
        const categories = await listCategories(
          tool.name === "add_expense" ? "expense" : "income",
        );
        const recent =
          tool.name === "add_expense"
            ? await listTransactions({ type: "expense", limit: 40 })
            : [];
        const choice = chooseCategoryForText(
          categoryText,
          categories.map((category) => category.name),
          recent.map((row) => ({
            description: row.note ?? "",
            category: row.categoryName ?? "",
          })),
          String(effectiveChanges.category ?? ""),
        );
        if (choice.category) {
          (data as Record<string, unknown>).category = choice.category;
          if (choice.assumed) assumptions.push("category");
        }
      } else if (previousAssumed.includes("category")) {
        assumptions.push("category");
      }
      if ("account" in options.changes) {
        const accounts = await listAccounts();
        if (
          accounts.length > 1 &&
          !accountEvidencedInText(
            latestUserText,
            String(data.account),
            accounts.map((account) => account.name),
          )
        ) {
          return {
            ok: false,
            error: "That account was not named in the user's message. Ask the user with ask_user.",
          };
        }
      }
      if (String(data.date ?? context.today) > context.today) {
        return { ok: false, error: "That date is in the future. Ask the user which date they meant." };
      }
    }
  }

  const previewContext = assumptions.length > 0 ? { ...context, assumptions } : context;
  let preview: ToolPreview;
  try {
    preview = tool.preview
      ? await tool.preview(data, previewContext)
      : { title: tool.description, lines: [], risk: tool.risk };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error && error.message ? error.message : "Check the change.",
    };
  }
  const fingerprint = computeFingerprint(tool.name, data, context.today);
  const db = await getDb();
  const [updated] = await db
    .update(agentActions)
    .set({ inputJson: data, previewJson: preview, fingerprint })
    .where(and(eq(agentActions.id, id), eq(agentActions.status, "proposed")))
    .returning();
  if (!updated) return { ok: false, error: "That proposal can no longer be updated." };
  return { ok: true, id, tool: tool.name, input: data, preview };
}
