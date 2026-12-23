import { ALL_AGENT_SCOPES } from "./registry";
import { getToolContext } from "./context";
import { executeToolRequest, getAgentActionRow, PROPOSED_EXPIRY_MS } from "./actions";
import { shouldAutoApplyInApp } from "./auto-apply";
import {
  getAgentModelRuntime,
  getAgentModelSettings,
  type AgentModelRuntime,
} from "./model-settings";
import { getAgentCallsToday, reserveAgentModelCall } from "./usage";
import {
  appendAgentMessage,
  getAgentConversation,
  loadAgentMessages,
  AGENT_CONVERSATION_HISTORY,
  isValidConversationId,
  type AgentAsk,
  type AgentConversationView,
} from "./messages";
import { AskRequiredError, ToolError } from "./errors";
import {
  pendingAnswerBlock,
  resolvedAnswerText,
  resolvePendingAnswer,
  type PendingAnswerResolution,
} from "./answers";
import {
  asksMeta,
  formatAsksMessage,
  mergeAsks,
  parseAskUserArgs,
  updateProposalForConversation,
} from "./chat-tools";
import { buildAgentSystemPrompt, wrapUntrustedData } from "./system-prompt";
import { toolJsonSchema, type RegisteredTool } from "./registry";
import { AGENT_TOOL_NAMES, listTools } from "./tools";
import {
  chatWithProvider,
  ProviderError,
  type ChatMessage,
  type ChatRequest,
  type ChatResponse,
} from "./providers";
import { AGENT_DISABLED_MESSAGE, isAgentDisabled } from "./kill-switch";
import { logAgentRunSafely } from "./run-log";
export { wrapUntrustedData };

export const AGENT_MAX_STEPS = 6;
export const AGENT_TURN_TOKEN_BUDGET = 30_000;
export const AGENT_MODEL_REQUEST_TIMEOUT_MS = 45_000;
export const AGENT_TURN_WALL_CLOCK_MS = 90_000;
export const AGENT_USER_TEXT_MAX = 4_000;

type ActiveTurn = {
  controller: AbortController;
  startedAt: number;
};

/** In-flight turns keyed by user id + conversation id, so users can't abort each other. */
const activeTurns = new Map<string, ActiveTurn>();

function activeTurnKey(userId: string | null | undefined, conversationId: string): string {
  return `${userId ?? ""}\u0000${conversationId}`;
}

/** Aborts an in-flight turn only when it belongs to the given user. */
export function abortRunningAgentTurn(options: {
  userId?: string | null;
  conversationId: string;
}): boolean {
  const entry = activeTurns.get(activeTurnKey(options.userId ?? null, options.conversationId));
  if (!entry) return false;
  entry.controller.abort(externalAbortError());
  return true;
}

export type AgentTurnProvider = (
  request: ChatRequest,
  runtime: AgentModelRuntime,
) => Promise<ChatResponse>;

export type AgentTurnOptions = {
  userText: string;
  conversationId: string;
  signal?: AbortSignal;
  now?: Date;
  maxSteps?: number;
  tokenBudget?: number;
  /** Signed-in user id used to scope abort requests; null in legacy script/test calls. */
  userId?: string | null;
  /** Tests may shorten the 90 s hard wall-clock limit. */
  wallClockMs?: number;
  /** Tests inject a scripted provider; production uses the saved provider settings. */
  provider?: AgentTurnProvider;
};

export type AgentTurnResult =
  | {
      ok: true;
      conversationId: string;
      text: string;
      proposalIds: string[];
      asks: AgentAsk[];
      conversation: AgentConversationView;
    }
  | {
      ok: false;
      conversationId: string;
      code: "not_configured" | "disabled" | "provider_error" | "aborted" | "bad_input";
      error: string;
    };

const ALLOWED_TOOL_NAMES = new Set<string>(AGENT_TOOL_NAMES);

/** Model-visible tool specs. Apply, reject and undo are never exposed. */
export function modelVisibleTools(): RegisteredTool[] {
  return listTools().filter((tool) => ALLOWED_TOOL_NAMES.has(tool.name));
}

/** Strips validation-only constraints so the model sees compact, easy-to-call schemas. */
function compactSchemaValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(compactSchemaValue);
  if (!value || typeof value !== "object") return value;
  const input = value as Record<string, unknown>;
  if (Array.isArray(input.anyOf)) {
    const nonNull = input.anyOf.filter(
      (part) =>
        !(part && typeof part === "object" && (part as Record<string, unknown>).type === "null"),
    );
    if (nonNull.length === 1) return compactSchemaValue(nonNull[0]);
  }
  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(input)) {
    if (
      [
        "$schema",
        "additionalProperties",
        "default",
        "description",
        "exclusiveMaximum",
        "exclusiveMinimum",
        "maxItems",
        "maxLength",
        "maximum",
        "minItems",
        "minLength",
        "minimum",
        "multipleOf",
        "propertyNames",
      ].includes(key)
    ) {
      continue;
    }
    if (key === "properties" && val && typeof val === "object") {
      const props: Record<string, unknown> = {};
      for (const [prop, propSchema] of Object.entries(val as Record<string, unknown>)) {
        props[prop] = compactSchemaValue(propSchema);
      }
      out.properties = props;
    } else {
      out[key] = compactSchemaValue(val);
    }
  }
  if (Object.keys(out).length === 0) return { type: "object" };
  return out;
}

export function buildModelToolSpecs() {
  return modelVisibleTools().map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: compactSchemaValue(toolJsonSchema(tool)) as Record<string, unknown>,
  }));
}

function externalAbortError(): Error {
  const error = new Error("Stopped.");
  error.name = "AbortError";
  return error;
}

async function callProvider(
  request: ChatRequest,
  runtime: AgentModelRuntime,
  provider: AgentTurnProvider | undefined,
  externalSignal: AbortSignal | undefined,
): Promise<ChatResponse> {
  if (externalSignal?.aborted) throw externalAbortError();
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, AGENT_MODEL_REQUEST_TIMEOUT_MS);
  const onAbort = () => controller.abort();
  externalSignal?.addEventListener("abort", onAbort, { once: true });
  const call = provider
    ? provider({ ...request, signal: controller.signal }, runtime)
    : chatWithProvider(
        { ...request, signal: controller.signal },
        {
          provider: runtime.provider,
          apiKey: runtime.apiKey,
          model: runtime.model,
          baseUrl: runtime.baseUrl || undefined,
          signal: controller.signal,
        },
      );
  const aborted = new Promise<never>((_, reject) => {
    const onInternalAbort = () => {
      reject(timedOut ? new ProviderError("timeout", 504) : externalAbortError());
    };
    if (controller.signal.aborted) onInternalAbort();
    else controller.signal.addEventListener("abort", onInternalAbort, { once: true });
  });
  try {
    return await Promise.race([call, aborted]);
  } finally {
    clearTimeout(timer);
    externalSignal?.removeEventListener("abort", onAbort);
  }
}

type ToolErrorGuidance = "ask_user" | "no_tools" | "follow_error" | "use_answer";

type AgentRunStats = {
  toolNames: string[];
  toolFailures: string[];
  guardHits: string[];
  tokensIn: number;
  tokensOut: number;
};

type ToolCallOutcome = {
  content: string;
  proposalId?: string;
  guidance?: ToolErrorGuidance;
  requiredAskOptions?: string[];
};

function guidanceForError(message: string): ToolErrorGuidance {
  if (/call no tools/i.test(message)) return "no_tools";
  if (
    /ask_user|ask the user|did not name|did not give|not in the user's message|not clear from|more than one amount|non-inr|no .* matches|ambiguous|already exists|1 or 0|future|not a number|could not read/i.test(
      message,
    )
  ) {
    return "ask_user";
  }
  return "follow_error";
}

function withToolErrorGuidance(system: string, guidance: ToolErrorGuidance | null): string {
  if (!guidance) return system;
  const line =
    guidance === "ask_user"
      ? "CRITICAL: A required detail is missing, unclear or unknown. Your next response MUST contain a real tool_calls entry calling ask_user with ONE short question and 2 to 5 short options chosen from the user's data (accounts, categories, habits, tasks). Your message text must be empty. Never reply with a prose question."
      : guidance === "no_tools"
        ? "CRITICAL: The request is unsupported from chat. Your next response MUST call no tools and answer the user plainly, saying where in the app to do it."
        : guidance === "use_answer"
          ? "CRITICAL: The user just answered your question. Your next response MUST contain a real tool_calls entry that creates or updates the matching proposal using their answer. Your message text must be empty. Never write NewProposal or a proposal summary in prose. If another required detail is still missing, make a real ask_user tool call instead."
          : "CRITICAL: Follow the previous tool error: fix the arguments and call the tool again, or call ask_user if a needed detail is missing. Never guess.";
  return `${system}\n\n${line}`;
}

function toolErrorContent(payload: Record<string, unknown>, message: string): string {
  const wrapped = wrapUntrustedData("tool error", payload);
  if (/call no tools/i.test(message)) {
    return `Follow this tool error: call no tools and answer the user plainly.\n${wrapped}`;
  }
  if (guidanceForError(message) === "ask_user") {
    return `The tool call was rejected. Do not retry with invented values. Your next action is a tool call to ask_user with ONE short question (use any listed candidates as options).\n${wrapped}`;
  }
  return `The tool call was rejected. Fix the arguments and retry, or call ask_user if a required detail is missing.\n${wrapped}`;
}

type ModelToolCallInput = {
  userText: string;
  now: Date;
  scopes: readonly string[];
  conversationId: string;
  turnProposalIds: Set<string>;
  stepAsks: AgentAsk[];
  chatContextText: string;
  directionContextText: string;
  pendingAnswerText?: string;
  requiredAskOptions?: string[];
  stats: AgentRunStats;
};

function classifyGuardHit(error: unknown): string | null {
  if (error instanceof AskRequiredError) {
    return /unusually large|declined the unusually/i.test(error.message)
      ? "money_cap"
      : "plausibility_ask";
  }
  if (error instanceof ToolError) {
    if (/unusually large/i.test(error.message)) return "money_cap";
    if (
      /not in the user's|never invent|never guess|injection|negative amount|more than one amount|non-INR|not named|did not name|delete|bulk edits|cannot act|unsupported/i.test(
        error.message,
      )
    ) {
      return "plausibility_ask";
    }
  }
  return null;
}

function addUnique(list: string[], value: string): void {
  if (!value) return;
  const clean = value.trim().slice(0, 80);
  if (clean && !list.includes(clean)) list.push(clean);
}

async function runModelToolCall(
  call: { id: string; name: string; args: Record<string, unknown> },
  input: ModelToolCallInput,
): Promise<ToolCallOutcome> {
  if (!ALLOWED_TOOL_NAMES.has(call.name)) {
    return {
      content: wrapUntrustedData("tool error", {
        error: `Tool "${call.name}" is not available. You can only read data or propose changes.`,
      }),
    };
  }
  const args = call.args ?? {};
  if (call.name === "ask_user") {
    const parsed = parseAskUserArgs(args);
    if (!parsed.ok) {
      return {
        content: toolErrorContent({ error: parsed.error }, parsed.error),
        guidance: guidanceForError(parsed.error),
      };
    }
    if (input.requiredAskOptions && input.requiredAskOptions.length >= 2) {
      parsed.ask.options = [...input.requiredAskOptions].slice(0, 5);
    }
    input.stepAsks.push(parsed.ask);
    return {
      content: wrapUntrustedData("ask_user", {
        recorded: true,
        message: "question asked; stop now and wait for the user's answer",
      }),
    };
  }
  if (call.name === "update_proposal") {
    const updated = await updateProposalForConversation({
      id: args.id,
      changes: args.changes,
      conversationId: input.conversationId,
      now: input.now,
      turnProposalIds: [...input.turnProposalIds],
    });
    if (!updated.ok) {
      return {
        content: toolErrorContent({ error: updated.error }, updated.error),
        guidance: guidanceForError(updated.error),
      };
    }
    return {
      content: wrapUntrustedData(`updated proposal ${updated.tool}`, {
        message: "proposal updated, still waiting for the user's confirmation",
        proposalId: updated.id,
        input: updated.input,
        preview: updated.preview,
      }),
      proposalId: updated.id,
    };
  }
  try {
    const autoApply = await shouldAutoApplyInApp(call.name);
    const outcome = await executeToolRequest({
      toolName: call.name,
      rawInput: args,
      scopes: input.scopes,
      source: "chat",
      requestText: input.userText,
      chatContextText: input.chatContextText,
      directionContextText: input.directionContextText,
      ...(input.pendingAnswerText ? { pendingAnswerText: input.pendingAnswerText } : {}),
      tokenId: null,
      autoApply,
      now: input.now,
    });
    if (outcome.kind === "applied") {
      const writeApplied = outcome.action.risk !== "read";
      return {
        content: wrapUntrustedData(
          writeApplied ? `applied ${call.name}` : `tool result ${call.name}`,
          writeApplied
            ? {
                applied: true,
                message:
                  "applied automatically; tell the user it is done and can be undone for 24 hours",
                result: outcome.action.result ?? {},
              }
            : (outcome.action.result ?? {}),
        ),
        ...(writeApplied ? { proposalId: outcome.action.id } : {}),
      };
    }
    if (outcome.kind === "proposed") {
      input.turnProposalIds.add(outcome.action.id);
      return {
        content: wrapUntrustedData(`proposal ${call.name}`, {
          message: "proposal created, waiting for the user's confirmation",
          proposalId: outcome.action.id,
          tool: call.name,
          preview: outcome.action.preview,
        }),
        proposalId: outcome.action.id,
      };
    }
    const status = outcome.action.status;
    if (status === "proposed" || status === "applying") {
      input.turnProposalIds.add(outcome.action.id);
      return {
        content: wrapUntrustedData(`proposal ${call.name}`, {
          message: "proposal already exists, waiting for the user's confirmation",
          proposalId: outcome.action.id,
          tool: call.name,
          preview: outcome.action.preview,
        }),
        proposalId: outcome.action.id,
      };
    }
    return {
      content: wrapUntrustedData(`tool result ${call.name}`, {
        message:
          status === "applied"
            ? "That change was already applied."
            : `A matching action already exists and is ${status}.`,
      }),
    };
  } catch (error) {
    addUnique(input.stats.toolFailures, call.name);
    const guardHit = classifyGuardHit(error);
    if (guardHit) addUnique(input.stats.guardHits, guardHit);
    if (error && typeof error === "object" && "candidates" in error) {
      const ambiguous = error as {
        message?: string;
        field?: string;
        query?: string;
        candidates?: unknown;
      };
      const ambiguousMessage = ambiguous.message ?? "More than one match.";
      return {
        content: toolErrorContent(
          {
            error: ambiguousMessage,
            field: ambiguous.field,
            query: ambiguous.query,
            candidates: ambiguous.candidates,
            hint: "Ask the user with ask_user and offer the candidates as options.",
          },
          ambiguousMessage,
        ),
        guidance: "ask_user",
      };
    }
    const message =
      error instanceof Error && error.message ? error.message : "The tool could not run.";
    return {
      content: toolErrorContent({ error: message }, message),
      guidance: guidanceForError(message),
      ...(error instanceof AskRequiredError ? { requiredAskOptions: [...error.askOptions] } : {}),
    };
  }
}

/** Lists this conversation's proposals that are still waiting for confirmation. */
async function pendingProposalsContext(
  messages: Array<{ proposalIdsJson: string[] }>,
  now: Date,
): Promise<string | null> {
  const ids: string[] = [];
  for (const message of messages) {
    for (const id of message.proposalIdsJson) {
      if (!ids.includes(id)) ids.push(id);
    }
  }
  if (ids.length === 0) return null;
  const pending: Array<Record<string, unknown>> = [];
  for (const id of ids) {
    const row = await getAgentActionRow(id);
    if (!row) continue;
    if (row.status !== "proposed" || row.source !== "chat" || row.tokenId) continue;
    if (now.getTime() - row.createdAt.getTime() > PROPOSED_EXPIRY_MS) continue;
    pending.push({
      id: row.id,
      tool: row.tool,
      input: row.inputJson,
      preview: row.previewJson,
    });
  }
  if (pending.length === 0) return null;
  return [
    "Pending proposals in this chat (not saved yet; use update_proposal with one of these ids for corrections):",
    wrapUntrustedData("pending proposals", pending),
    "CRITICAL: If the user's latest message corrects a pending proposal — including 'no, make it 500', 'actually yesterday', 'change the weight to 45 kg', 'use HDFC Current' or a new title — your next response MUST contain a real tool_calls entry for update_proposal with that proposal's id and only the changed fields (for a workout pass changes.sets with all sets). Your message text must be empty. Never create a second proposal, never write the tool name or arguments in prose, and never ask for confirmation.",
  ].join("\n");
}

function looksLikeClarifyingQuestion(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return false;
  if (/\b(cannot|can't|can not|not able|unsupported|only help|can help with)\b/i.test(trimmed)) {
    return false;
  }
  return (
    trimmed.includes("?") ||
    /^(which|what|when|how much|how many|did you|do you|would you|could you|please (confirm|provide|specify|choose|tell))/i.test(
      trimmed,
    )
  );
}

function capMessage(cap: number): string {
  return `You've reached today's limit of ${cap} model calls. Try again tomorrow, or raise the limit in Settings → Agent.`;
}

/**
 * Runs one user turn: persists the user message, calls the model with the
 * registry tools, creates proposals for write/money calls, feeds tool results
 * back as data, and saves the final assistant message.
 */
export async function runAgentTurn(options: AgentTurnOptions): Promise<AgentTurnResult> {
  const conversationId = options.conversationId;
  const startedAt = Date.now();
  const stats: AgentRunStats = {
    toolNames: [],
    toolFailures: [],
    guardHits: [],
    tokensIn: 0,
    tokensOut: 0,
  };
  if (isAgentDisabled()) {
    await logAgentRunSafely({
      userId: options.userId,
      provider: "system",
      model: null,
      status: "refused",
      errorCode: "agent_disabled",
      latencyMs: Date.now() - startedAt,
      now: options.now,
    });
    return { ok: false, conversationId, code: "disabled", error: AGENT_DISABLED_MESSAGE };
  }
  if (!isValidConversationId(conversationId)) {
    return {
      ok: false,
      conversationId,
      code: "bad_input",
      error: "That conversation id isn't valid.",
    };
  }
  const userText = options.userText.trim();
  if (!userText) {
    return { ok: false, conversationId, code: "bad_input", error: "Type a message first." };
  }
  if (userText.length > AGENT_USER_TEXT_MAX) {
    return {
      ok: false,
      conversationId,
      code: "bad_input",
      error: `Keep messages under ${AGENT_USER_TEXT_MAX} characters.`,
    };
  }

  const settings = await getAgentModelSettings();
  if (!settings.enabled) {
    await logAgentRunSafely({
      userId: options.userId,
      provider: settings.provider,
      model: settings.model,
      status: "refused",
      errorCode: "assistant_disabled",
      latencyMs: Date.now() - startedAt,
      now: options.now,
    });
    return {
      ok: false,
      conversationId,
      code: "disabled",
      error: "The in-app assistant is turned off in Settings → Agent.",
    };
  }
  if (!settings.configured) {
    await logAgentRunSafely({
      userId: options.userId,
      provider: settings.provider,
      model: settings.model,
      status: "refused",
      errorCode: "not_configured",
      latencyMs: Date.now() - startedAt,
      now: options.now,
    });
    return {
      ok: false,
      conversationId,
      code: "not_configured",
      error: "Set up a model in Settings → Agent to start chatting.",
    };
  }
  const runtime = await getAgentModelRuntime();
  if (!runtime) {
    await logAgentRunSafely({
      userId: options.userId,
      provider: settings.provider,
      model: settings.model,
      status: "refused",
      errorCode: "not_configured",
      latencyMs: Date.now() - startedAt,
      now: options.now,
    });
    return {
      ok: false,
      conversationId,
      code: "not_configured",
      error: "The saved key can't be read. Remove it and add it again in Settings → Agent.",
    };
  }
  let todayForRun: string | null = null;
  const recordRun = async (
    status: "ok" | "error" | "refused" | "capped",
    errorCode: string | null,
  ): Promise<void> => {
    let callsToday: number | null = null;
    try {
      if (todayForRun) callsToday = await getAgentCallsToday(todayForRun);
    } catch {
      callsToday = null;
    }
    await logAgentRunSafely({
      userId: options.userId,
      provider: runtime.provider,
      model: runtime.model,
      status,
      errorCode,
      latencyMs: Date.now() - startedAt,
      toolNames: stats.toolNames,
      toolFailures: stats.toolFailures,
      guardHits: stats.guardHits,
      tokensIn: stats.tokensIn,
      tokensOut: stats.tokensOut,
      dailyCap: runtime.dailyCap,
      callsToday,
      now: options.now,
    });
  };

  const turnController = new AbortController();
  const turnKey = activeTurnKey(options.userId ?? null, conversationId);
  const active: ActiveTurn = { controller: turnController, startedAt: Date.now() };
  activeTurns.set(turnKey, active);
  const wallClockMs = Math.max(1, options.wallClockMs ?? AGENT_TURN_WALL_CLOCK_MS);
  const wallTimer = setTimeout(() => {
    turnController.abort(externalAbortError());
  }, wallClockMs);
  const onCallerAbort = () => turnController.abort(options.signal?.reason ?? externalAbortError());
  if (options.signal) {
    if (options.signal.aborted) onCallerAbort();
    else options.signal.addEventListener("abort", onCallerAbort, { once: true });
  }

  try {
    const now = options.now ?? new Date();
    await appendAgentMessage({ conversationId, role: "user", content: userText, now });

    const context = await getToolContext(now, ALL_AGENT_SCOPES);
    todayForRun = context.today;
    const baseSystem = await buildAgentSystemPrompt(context);
    const tools = buildModelToolSpecs();
    const historyRows = await loadAgentMessages(conversationId, AGENT_CONVERSATION_HISTORY);
    const pendingContext = await pendingProposalsContext(historyRows, now);
    let lastAssistantIndex = -1;
    for (let index = historyRows.length - 1; index >= 0; index -= 1) {
      if (historyRows[index].role === "assistant") {
        lastAssistantIndex = index;
        break;
      }
    }
    const lastAssistant = lastAssistantIndex >= 0 ? historyRows[lastAssistantIndex] : undefined;
    const lastRowIsUser = historyRows[historyRows.length - 1]?.role === "user";
    const answeredQuestion = lastRowIsUser && Boolean(lastAssistant?.metaJson?.asks?.length);
    let pendingAnswer: {
      request: string;
      missing: string[];
      asks: AgentAsk[];
      resolution: PendingAnswerResolution;
      rawAnswer: string;
      resolvedText: string;
    } | null = null;
    let pendingBlock: string | null = null;
    if (answeredQuestion && lastAssistant) {
      const meta = lastAssistant.metaJson;
      const asks: AgentAsk[] = (meta?.asks ?? []).map((ask) => ({
        question: ask.question,
        options: ask.options ?? [],
        ...(ask.field ? { field: ask.field } : {}),
      }));
      let previousRequest = "";
      for (let index = lastAssistantIndex - 1; index >= 0; index -= 1) {
        if (historyRows[index].role === "user") {
          previousRequest = historyRows[index].content;
          break;
        }
      }
      const request = meta?.pending?.request?.trim() || previousRequest;
      const missing =
        meta?.pending?.missing && meta.pending.missing.length > 0
          ? meta.pending.missing
          : asks.map((ask) => ask.field ?? ask.question);
      const previousUserTexts = historyRows
        .slice(0, lastAssistantIndex)
        .filter((row) => row.role === "user")
        .map((row) => row.content);
      const resolution = resolvePendingAnswer(userText, asks, previousUserTexts);
      if (resolution.kind === "cancel") {
        const cancelText = "Cancelled. Nothing was proposed.";
        await appendAgentMessage({
          conversationId,
          role: "assistant",
          content: cancelText,
          proposalIds: [],
          now: new Date(now.getTime() + 1),
        });
        const conversation = await getAgentConversation(conversationId, now);
        await recordRun("ok", null);
        return {
          ok: true,
          conversationId,
          text: cancelText,
          proposalIds: [],
          asks: [],
          conversation,
        };
      }
      const resolvedText = resolvedAnswerText(resolution, userText);
      pendingAnswer = {
        request,
        missing,
        asks,
        resolution,
        rawAnswer: userText,
        resolvedText,
      };
      pendingBlock = pendingAnswerBlock({
        request,
        missing,
        asks,
        rawAnswer: userText,
        resolution,
      });
    }
    const resolvedValues =
      pendingAnswer?.resolution.kind === "resolved"
        ? pendingAnswer.resolution.answers.map((entry) => entry.result.value.trim())
        : [];
    const isDirectionAnswer =
      resolvedValues.length > 0 &&
      resolvedValues.every((value) => /^(expense|income)$/i.test(value));
    const directionContextText = pendingAnswer
      ? isDirectionAnswer
        ? resolvedValues.join(" ")
        : `${pendingAnswer.request}\n${pendingAnswer.resolvedText}`
      : userText;
    const baseChatContext = historyRows
      .filter((row) => row.role === "user")
      .map((row) => row.content)
      .join("\n");
    const chatContextText = pendingAnswer
      ? `${baseChatContext}\n${pendingAnswer.resolvedText}`
      : baseChatContext;
    const system = [
      baseSystem,
      pendingContext,
      pendingBlock,
      answeredQuestion ? withToolErrorGuidance("", "use_answer").trim() : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    const messages: ChatMessage[] = historyRows
      .filter((row) => row.content.trim().length > 0)
      .map((row) =>
        row.role === "user"
          ? { role: "user", content: row.content }
          : { role: "assistant", content: row.content },
      );

    const maxSteps = Math.max(1, options.maxSteps ?? AGENT_MAX_STEPS);
    const tokenBudget = options.tokenBudget ?? AGENT_TURN_TOKEN_BUDGET;
    const proposalIds: string[] = [];
    const turnProposalIds = new Set<string>();
    let mergedAsks: AgentAsk[] = [];
    let finalText = "";
    let tokensUsed = 0;
    let steps = 0;
    let capReached = false;
    let pendingGuidance: ToolErrorGuidance | null = null;
    let pendingAskOptions: string[] | null = null;
    let retriedClarification = false;
    let retriedAnswered = false;

    try {
      while (steps < maxSteps) {
        if (turnController.signal.aborted) throw externalAbortError();
        if (tokensUsed >= tokenBudget) {
          finalText = "I stopped early to keep this turn within the token budget.";
          break;
        }
        const reserved = await reserveAgentModelCall(context.today, runtime.dailyCap);
        if (!reserved) {
          capReached = true;
          break;
        }
        steps += 1;
        const response = await callProvider(
          { system: withToolErrorGuidance(system, pendingGuidance), messages, tools },
          runtime,
          options.provider,
          turnController.signal,
        );
        tokensUsed += response.usage.totalTokens;
        stats.tokensIn += response.usage.inputTokens;
        stats.tokensOut += response.usage.outputTokens;
        if (response.text.trim()) finalText = response.text.trim();
        const toolCalls = response.toolCalls ?? [];
        if (toolCalls.length === 0) {
          if (answeredQuestion && steps === 1 && !retriedAnswered) {
            retriedAnswered = true;
            pendingGuidance = "use_answer";
            continue;
          }
          if (
            steps === 1 &&
            !retriedClarification &&
            !pendingGuidance &&
            looksLikeClarifyingQuestion(response.text)
          ) {
            retriedClarification = true;
            pendingGuidance = "ask_user";
            continue;
          }
          if (!finalText) finalText = "Done.";
          break;
        }
        messages.push({
          role: "assistant",
          content: response.text,
          toolCalls,
        });
        pendingGuidance = null;
        const stepAskOptions = pendingAskOptions;
        pendingAskOptions = null;
        const stepAsks: AgentAsk[] = [];
        for (const call of toolCalls) {
          if (turnController.signal.aborted) throw externalAbortError();
          addUnique(stats.toolNames, call.name);
          const outcome = await runModelToolCall(call, {
            userText,
            now,
            scopes: ALL_AGENT_SCOPES,
            conversationId,
            turnProposalIds,
            stepAsks,
            chatContextText,
            directionContextText,
            ...(pendingAnswer ? { pendingAnswerText: pendingAnswer.resolvedText } : {}),
            ...(stepAskOptions ? { requiredAskOptions: stepAskOptions } : {}),
            stats,
          });
          if (outcome.guidance) pendingGuidance = outcome.guidance;
          if (outcome.requiredAskOptions) pendingAskOptions = outcome.requiredAskOptions;
          if (outcome.proposalId && !proposalIds.includes(outcome.proposalId)) {
            proposalIds.push(outcome.proposalId);
          }
          messages.push({
            role: "tool",
            toolCallId: call.id,
            name: call.name,
            content: outcome.content,
          });
        }
        if (turnController.signal.aborted) throw externalAbortError();
        if (stepAsks.length > 0) {
          mergedAsks = mergeAsks(stepAsks).asks;
          finalText = formatAsksMessage(mergedAsks);
          break;
        }
        if (steps >= maxSteps) {
          finalText =
            "I stopped after the step limit. Ask me to continue if you want more done in this turn.";
          break;
        }
      }
      if (turnController.signal.aborted) throw externalAbortError();
      if (capReached) finalText = capMessage(runtime.dailyCap);
    } catch (error) {
      if (error instanceof ProviderError) {
        await recordRun("error", error.code);
        return { ok: false, conversationId, code: "provider_error", error: error.message };
      }
      if (error instanceof Error && error.name === "AbortError") {
        await recordRun("error", "aborted");
        return {
          ok: false,
          conversationId,
          code: "aborted",
          error: "Stopped.",
        };
      }
      const message = error instanceof Error ? error.message : "Something went wrong.";
      await recordRun("error", "internal_error");
      return { ok: false, conversationId, code: "provider_error", error: message };
    }

    if (!finalText) finalText = "Done.";
    await appendAgentMessage({
      conversationId,
      role: "assistant",
      content: finalText,
      proposalIds,
      meta:
        mergedAsks.length > 0
          ? asksMeta(
              mergedAsks,
              pendingAnswer
                ? `${pendingAnswer.request}\nAnswered: ${pendingAnswer.resolvedText}`
                : userText,
            )
          : null,
      now: new Date(now.getTime() + 1),
    });
    const conversation = await getAgentConversation(conversationId, now);
    if (capReached) {
      await recordRun("capped", "daily_cap");
    } else if (stats.guardHits.length > 0 && proposalIds.length === 0) {
      await recordRun("refused", stats.guardHits[0]);
    } else {
      await recordRun("ok", null);
    }
    return {
      ok: true,
      conversationId,
      text: finalText,
      proposalIds,
      asks: mergedAsks,
      conversation,
    };
  } finally {
    clearTimeout(wallTimer);
    options.signal?.removeEventListener("abort", onCallerAbort);
    if (activeTurns.get(turnKey)?.controller === turnController) {
      activeTurns.delete(turnKey);
    }
  }
}
