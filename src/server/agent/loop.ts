import { ALL_AGENT_SCOPES } from "./registry";
import { getToolContext } from "./context";
import { executeToolRequest } from "./actions";
import { shouldAutoApplyInApp } from "./auto-apply";
import {
  getAgentModelRuntime,
  getAgentModelSettings,
  type AgentModelRuntime,
} from "./model-settings";
import { reserveAgentModelCall } from "./usage";
import {
  appendAgentMessage,
  getAgentConversation,
  loadAgentMessages,
  AGENT_CONVERSATION_HISTORY,
  isValidConversationId,
  type AgentConversationView,
} from "./messages";
import { buildAgentSystemPrompt, wrapUntrustedData } from "./system-prompt";
import { toolJsonSchema, type RegisteredTool } from "./registry";
import { AGENT_TOOL_NAMES, listTools } from "./tools";
import { chatWithProvider, ProviderError, type ChatMessage, type ChatRequest, type ChatResponse } from "./providers";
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
      conversation: AgentConversationView;
    }
  | {
      ok: false;
      conversationId: string;
      code:
        | "not_configured"
        | "disabled"
        | "provider_error"
        | "aborted"
        | "bad_input";
      error: string;
    };

const ALLOWED_TOOL_NAMES = new Set<string>(AGENT_TOOL_NAMES);

/** Model-visible tool specs. Apply, reject and undo are never exposed. */
export function modelVisibleTools(): RegisteredTool[] {
  return listTools().filter((tool) => ALLOWED_TOOL_NAMES.has(tool.name));
}

export function buildModelToolSpecs() {
  return modelVisibleTools().map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: toolJsonSchema(tool),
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

type ToolCallOutcome = { content: string; proposalId?: string };

async function runModelToolCall(
  call: { id: string; name: string; args: Record<string, unknown> },
  input: { userText: string; now: Date; scopes: readonly string[] },
): Promise<ToolCallOutcome> {
  if (!ALLOWED_TOOL_NAMES.has(call.name)) {
    return {
      content: wrapUntrustedData("tool error", {
        error: `Tool "${call.name}" is not available. You can only read data or propose changes.`,
      }),
    };
  }
  try {
    const autoApply = await shouldAutoApplyInApp(call.name);
    const outcome = await executeToolRequest({
      toolName: call.name,
      rawInput: call.args ?? {},
      scopes: input.scopes,
      source: "chat",
      requestText: input.userText,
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
                message: "applied automatically; tell the user it is done and can be undone for 24 hours",
                result: outcome.action.result ?? {},
              }
            : (outcome.action.result ?? {}),
        ),
        ...(writeApplied ? { proposalId: outcome.action.id } : {}),
      };
    }
    if (outcome.kind === "proposed") {
      return {
        content: wrapUntrustedData(`proposal ${call.name}`, {
          message: "proposal created, waiting for the user's confirmation",
          preview: outcome.action.preview,
        }),
        proposalId: outcome.action.id,
      };
    }
    const status = outcome.action.status;
    if (status === "proposed" || status === "applying") {
      return {
        content: wrapUntrustedData(`proposal ${call.name}`, {
          message: "proposal already exists, waiting for the user's confirmation",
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
    if (error && typeof error === "object" && "candidates" in error) {
      const ambiguous = error as {
        message?: string;
        field?: string;
        query?: string;
        candidates?: unknown;
      };
      return {
        content: wrapUntrustedData("tool error", {
          error: ambiguous.message ?? "More than one match.",
          field: ambiguous.field,
          query: ambiguous.query,
          candidates: ambiguous.candidates,
        }),
      };
    }
    const message =
      error instanceof Error && error.message ? error.message : "The tool could not run.";
    return { content: wrapUntrustedData("tool error", { error: message }) };
  }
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
    return {
      ok: false,
      conversationId,
      code: "disabled",
      error: "The in-app assistant is turned off in Settings → Agent.",
    };
  }
  if (!settings.configured) {
    return {
      ok: false,
      conversationId,
      code: "not_configured",
      error: "Set up a model in Settings → Agent to start chatting.",
    };
  }
  const runtime = await getAgentModelRuntime();
  if (!runtime) {
    return {
      ok: false,
      conversationId,
      code: "not_configured",
      error: "The saved key can't be read. Remove it and add it again in Settings → Agent.",
    };
  }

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
    const system = await buildAgentSystemPrompt(context);
    const tools = buildModelToolSpecs();
    const historyRows = await loadAgentMessages(conversationId, AGENT_CONVERSATION_HISTORY);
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
    let finalText = "";
    let tokensUsed = 0;
    let steps = 0;
    let capReached = false;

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
          { system, messages, tools },
          runtime,
          options.provider,
          turnController.signal,
        );
        tokensUsed += response.usage.totalTokens;
        if (response.text.trim()) finalText = response.text.trim();
        const toolCalls = response.toolCalls ?? [];
        if (toolCalls.length === 0) {
          if (!finalText) finalText = "Done.";
          break;
        }
        messages.push({
          role: "assistant",
          content: response.text,
          toolCalls,
        });
        for (const call of toolCalls) {
          if (turnController.signal.aborted) throw externalAbortError();
          const outcome = await runModelToolCall(call, {
            userText,
            now,
            scopes: ALL_AGENT_SCOPES,
          });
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
        return { ok: false, conversationId, code: "provider_error", error: error.message };
      }
      if (error instanceof Error && error.name === "AbortError") {
        return {
          ok: false,
          conversationId,
          code: "aborted",
          error: "Stopped.",
        };
      }
      const message = error instanceof Error ? error.message : "Something went wrong.";
      return { ok: false, conversationId, code: "provider_error", error: message };
    }

    if (!finalText) finalText = "Done.";
    await appendAgentMessage({
      conversationId,
      role: "assistant",
      content: finalText,
      proposalIds,
      now: new Date(now.getTime() + 1),
    });
    const conversation = await getAgentConversation(conversationId, now);
    return { ok: true, conversationId, text: finalText, proposalIds, conversation };
  } finally {
    clearTimeout(wallTimer);
    options.signal?.removeEventListener("abort", onCallerAbort);
    if (activeTurns.get(turnKey)?.controller === turnController) {
      activeTurns.delete(turnKey);
    }
  }
}
