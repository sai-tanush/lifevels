"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getToolContext } from "@/server/agent/context";
import {
  computeFingerprint,
  getAgentActionRow,
  listPendingAgentActions,
  viewAgentAction,
} from "@/server/agent/actions";
import {
  applyAgentAction,
  rejectAgentAction,
  undoAgentAction as undoAgentActionRow,
} from "@/server/agent/actions";
import { serializeAgentAction as serializeAction } from "@/server/agent/serialize";
import { getAgentModelSettings } from "@/server/agent/model-settings";
import { getAgentAutoApplySettings } from "@/server/agent/auto-apply";
import { getVoiceSettings } from "@/server/voice/settings";
import { syncAlertSuggestions } from "@/server/agent/suggestions";
import { getTodayCheckinGaps } from "@/server/agent/checkin";
import { AGENT_CHECKIN_PREFILL, type CheckinGap } from "@/lib/agent-checkin";
import {
  clearAgentConversation,
  getAgentConversation,
  isValidConversationId,
} from "@/server/agent/messages";
import { abortRunningAgentTurn, runAgentTurn } from "@/server/agent/loop";
import { AGENT_DISABLED_MESSAGE, isAgentDisabled } from "@/server/agent/kill-switch";
import { revalidateForTool } from "@/server/agent/revalidate";
import { getTool } from "@/server/agent/tools";
import { getDb } from "@/server/db/context";
import { withActivity } from "@/server/admin/activity/record";
import { agentActions } from "@/server/db/schema";
import { and, eq } from "drizzle-orm";
import { getCurrentUser } from "@/server/system/current-user";
import { friendlyValidationMessage } from "@/lib/validation-messages";
import type {
  AgentActionResult,
  AgentApplyAllResult,
  AgentChatState,
  AgentConversationSnapshot,
} from "@/lib/agent-chat-types";

function serializeConversation(
  conversation: Awaited<ReturnType<typeof getAgentConversation>>,
): AgentConversationSnapshot {
  return {
    conversationId: conversation.conversationId,
    messages: conversation.messages.map((message) => ({
      id: message.id,
      role: message.role,
      content: message.content,
      proposalIds: message.proposalIds,
      meta: message.meta,
      createdAt: message.createdAt,
    })),
    proposals: conversation.proposals.map(serializeAction),
  };
}

function safeRevalidate(path: string, type?: "page" | "layout") {
  try {
    if (type) revalidatePath(path, type);
    else revalidatePath(path);
  } catch {
    // Unit tests call actions outside a Next request scope.
  }
}

function revalidateAgentPages() {
  safeRevalidate("/settings/agent");
  safeRevalidate("/settings/agent/actions/[id]", "page");
}

async function signedInUser() {
  const user = await getCurrentUser();
  return user;
}

const conversationIdSchema = z.string().trim().min(1).max(100);
const messageSchema = z.object({
  conversationId: conversationIdSchema,
  text: z
    .string()
    .trim()
    .min(1, "Type a message.")
    .max(4000, "Keep messages under 4000 characters."),
});

export async function getAgentChatState(conversationId?: string | null): Promise<AgentChatState> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to use the assistant." };
  if (isAgentDisabled()) return { ok: false, error: AGENT_DISABLED_MESSAGE };
  const settings = await getAgentModelSettings();
  const id =
    conversationId && isValidConversationId(conversationId) ? conversationId : "default-session";
  const conversation = isValidConversationId(id)
    ? await getAgentConversation(id)
    : { conversationId: id, messages: [], proposals: [] };
  await syncAlertSuggestions().catch(() => undefined);
  const [pendingAll, autoApply, voice] = await Promise.all([
    listPendingAgentActions({ limit: 30 }),
    getAgentAutoApplySettings(),
    getVoiceSettings(),
  ]);
  const serializedPending = pendingAll.map(serializeAction);
  return {
    ok: true,
    settings: {
      provider: settings.provider,
      model: settings.model,
      baseUrl: settings.baseUrl,
      dailyCap: settings.dailyCap,
      enabled: settings.enabled,
      hasKey: settings.hasKey,
      keyLast4: settings.keyLast4,
      voiceLanguage: settings.voiceLanguage,
      voiceEngine: voice.engine,
      voiceModel: voice.model,
      voiceInputLanguage: voice.language,
      voiceAutoSend: voice.autoSend,
      configured: settings.configured,
      autoApplyEnabled: autoApply.enabled,
      autoApplyTools: autoApply.tools,
      autoApplyDailyCap: autoApply.dailyCap,
    },
    conversation: serializeConversation(conversation),
    pendingProposals: serializedPending.filter((proposal) => !proposal.alertId),
    suggestedProposals: serializedPending.filter((proposal) => Boolean(proposal.alertId)),
  };
}

export async function sendAgentMessage(input: { conversationId: string; text: string }): Promise<
  | { ok: true; conversation: AgentConversationSnapshot; text: string }
  | {
      ok: false;
      error: string;
      code?: string;
      conversation?: AgentConversationSnapshot;
    }
> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to use the assistant." };
  if (isAgentDisabled()) return { ok: false, error: AGENT_DISABLED_MESSAGE, code: "disabled" };
  const parsed = messageSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: friendlyValidationMessage(parsed.error, { fallback: "Check the message." }) };
  }
  if (!isValidConversationId(parsed.data.conversationId)) {
    return { ok: false, error: "That conversation id isn't valid." };
  }
  const result = await withActivity("agent.chat", () =>
    runAgentTurn({
      userText: parsed.data.text,
      conversationId: parsed.data.conversationId,
      userId: user.id,
    }),
  );
  if (!result.ok) {
    const conversation = await getAgentConversation(parsed.data.conversationId);
    return {
      ok: false,
      error: result.error,
      code: result.code,
      conversation: serializeConversation(conversation),
    };
  }
  safeRevalidate("/settings/agent");
  return {
    ok: true,
    conversation: serializeConversation(result.conversation),
    text: result.text,
  };
}

export async function abortAgentTurn(
  conversationId: string,
): Promise<{ ok: true; stopped: boolean } | { ok: false; error: string }> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to stop the assistant." };
  if (!isValidConversationId(conversationId)) {
    return { ok: false, error: "That conversation id isn't valid." };
  }
  const stopped = abortRunningAgentTurn({ userId: user.id, conversationId });
  return { ok: true, stopped };
}

export async function loadAgentConversation(
  conversationId: string,
): Promise<{ ok: true; conversation: AgentConversationSnapshot } | { ok: false; error: string }> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to view the assistant." };
  if (!isValidConversationId(conversationId)) {
    return { ok: false, error: "That conversation id isn't valid." };
  }
  const conversation = await getAgentConversation(conversationId);
  return { ok: true, conversation: serializeConversation(conversation) };
}

export async function clearAgentChat(
  conversationId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to clear the chat." };
  if (!isValidConversationId(conversationId)) {
    return { ok: false, error: "That conversation id isn't valid." };
  }
  await clearAgentConversation(conversationId);
  safeRevalidate("/settings/agent");
  return { ok: true };
}

function actionErrorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "Something went wrong. Try again.";
}

export async function applyProposal(id: string): Promise<AgentActionResult> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to apply this change." };
  if (!id) return { ok: false, error: "Missing change." };
  try {
    const applied = await applyAgentAction(id);
    revalidateForTool(applied.tool);
    revalidateAgentPages();
    return { ok: true, action: serializeAction(applied) };
  } catch (error) {
    revalidateAgentPages();
    return { ok: false, error: actionErrorMessage(error) };
  }
}

export async function rejectProposal(id: string): Promise<AgentActionResult> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to reject this change." };
  if (!id) return { ok: false, error: "Missing change." };
  try {
    const rejected = await rejectAgentAction(id);
    if (rejected.alertId) safeRevalidate("/finance/alerts");
    revalidateAgentPages();
    return { ok: true, action: serializeAction(rejected) };
  } catch (error) {
    revalidateAgentPages();
    return { ok: false, error: actionErrorMessage(error) };
  }
}

export async function undoAction(id: string): Promise<AgentActionResult> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to undo this action." };
  if (!id) return { ok: false, error: "Missing action." };
  try {
    const undone = await undoAgentActionRow(id);
    revalidateForTool(undone.tool);
    revalidateAgentPages();
    return { ok: true, action: serializeAction(undone) };
  } catch (error) {
    revalidateAgentPages();
    return { ok: false, error: actionErrorMessage(error) };
  }
}

export async function applyAll(ids: string[]): Promise<AgentApplyAllResult> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to apply these changes." };
  const parsed = z.array(z.string().min(1).max(100)).max(30).safeParse(ids);
  if (!parsed.success) return { ok: false, error: "Check the chosen changes." };
  const applied: string[] = [];
  const errors: Array<{ id: string; error: string }> = [];
  for (const id of parsed.data) {
    try {
      const result = await applyAgentAction(id);
      applied.push(id);
      revalidateForTool(result.tool);
    } catch (error) {
      errors.push({ id, error: actionErrorMessage(error) });
    }
  }
  revalidateAgentPages();
  return { ok: true, applied, errors };
}

const editInputSchema = z.record(z.string(), z.unknown());

export async function updateProposalInput(input: {
  id: string;
  input: Record<string, unknown>;
}): Promise<AgentActionResult> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to edit this change." };
  if (!input.id) return { ok: false, error: "Missing change." };
  const parsedInput = editInputSchema.safeParse(input.input);
  if (!parsedInput.success) return { ok: false, error: "Check the change fields." };
  const row = await getAgentActionRow(input.id);
  if (!row) return { ok: false, error: "That change no longer exists." };
  if (row.status !== "proposed") {
    return { ok: false, error: `This change is ${row.status} and can't be edited.` };
  }
  const tool = getTool(row.tool);
  if (!tool) return { ok: false, error: "That tool is no longer available." };
  const validated = tool.input.safeParse(parsedInput.data);
  if (!validated.success) {
    return {
      ok: false,
      error: friendlyValidationMessage(validated.error, { fallback: "Check the change fields." }),
    };
  }
  const now = new Date();
  const context = await getToolContext(now);
  const previousPreview =
    row.previewJson && typeof row.previewJson === "object"
      ? (row.previewJson as { assumed?: unknown })
      : {};
  const previousAssumed = Array.isArray(previousPreview.assumed)
    ? previousPreview.assumed.filter((entry): entry is string => typeof entry === "string")
    : [];
  const previousInput =
    row.inputJson && typeof row.inputJson === "object"
      ? (row.inputJson as Record<string, unknown>)
      : {};
  const nextInput = validated.data as Record<string, unknown>;
  const changedKeys = new Set<string>();
  for (const key of new Set([...Object.keys(previousInput), ...Object.keys(nextInput)])) {
    if (JSON.stringify(previousInput[key]) !== JSON.stringify(nextInput[key])) {
      changedKeys.add(key);
    }
  }
  const assumptions = previousAssumed.filter((entry) => !changedKeys.has(entry));
  const previewContext = assumptions.length > 0 ? { ...context, assumptions } : context;
  let preview;
  try {
    preview = tool.preview
      ? await tool.preview(validated.data, previewContext)
      : { title: tool.description, lines: [], risk: tool.risk };
  } catch (error) {
    return { ok: false, error: actionErrorMessage(error) };
  }
  const fingerprint = computeFingerprint(tool.name, validated.data, context.today);
  const db = await getDb();
  const [updated] = await db
    .update(agentActions)
    .set({
      inputJson: validated.data as Record<string, unknown>,
      previewJson: preview,
      fingerprint,
    })
    .where(and(eq(agentActions.id, input.id), eq(agentActions.status, "proposed")))
    .returning();
  if (!updated) return { ok: false, error: "That change can no longer be edited." };
  revalidateAgentPages();
  return { ok: true, action: serializeAction(viewAgentAction(updated, now)) };
}

export async function getAgentCheckinPrefill(): Promise<
  { ok: true; prefill: string; chips: CheckinGap[] } | { ok: false; error: string }
> {
  const user = await signedInUser();
  if (!user) return { ok: false, error: "Sign in again to use the assistant." };
  try {
    const context = await getToolContext();
    const { gaps } = await getTodayCheckinGaps(context.today);
    return { ok: true, prefill: AGENT_CHECKIN_PREFILL, chips: gaps };
  } catch {
    return { ok: false, error: "Could not load today's gaps." };
  }
}
