import {
  mapProviderHttpError,
  normalizeUsage,
  ProviderError,
  type ChatRequest,
  type ChatResponse,
  type ChatToolCall,
} from "./types";
import { fetchWithLimits, ProviderNetworkError } from "../ssrf";

export const ANTHROPIC_DEFAULT_BASE_URL = "https://api.anthropic.com";
export const ANTHROPIC_VERSION = "2023-06-01";

/**
 * Pure mapping to Anthropic Messages API. Verified against the official docs
 * (https://platform.claude.com/docs/en/api/messages): headers x-api-key and
 * anthropic-version 2023-06-01, POST /v1/messages, top-level `system`,
 * `messages` with text/tool_use/tool_result content blocks, `tools` with
 * `input_schema`, response `content[].type` and `usage.input_tokens/output_tokens`.
 */
export function buildAnthropicRequest(
  request: ChatRequest,
  model: string,
): Record<string, unknown> {
  const messages: Array<Record<string, unknown>> = [];
  let pendingToolResults: Array<Record<string, unknown>> = [];
  const flushTools = () => {
    if (pendingToolResults.length === 0) return;
    messages.push({ role: "user", content: pendingToolResults });
    pendingToolResults = [];
  };
  for (const message of request.messages) {
    if (message.role === "tool") {
      pendingToolResults.push({
        type: "tool_result",
        tool_use_id: message.toolCallId,
        content: message.content,
      });
      continue;
    }
    flushTools();
    if (message.role === "user") {
      messages.push({ role: "user", content: message.content });
    } else {
      const content: Array<Record<string, unknown>> = [];
      if (message.content) content.push({ type: "text", text: message.content });
      for (const call of message.toolCalls ?? []) {
        content.push({
          type: "tool_use",
          id: call.id,
          name: call.name,
          input: call.args ?? {},
        });
      }
      messages.push({ role: "assistant", content: content.length > 0 ? content : "" });
    }
  }
  flushTools();
  const body: Record<string, unknown> = {
    model,
    max_tokens: request.maxTokens ?? 1024,
    system: request.system,
    messages,
  };
  if (request.tools.length > 0) {
    body.tools = request.tools.map((tool) => ({
      name: tool.name,
      description: tool.description,
      input_schema: tool.inputSchema,
    }));
  }
  return body;
}

/** Pure parsing of an Anthropic Messages response. */
export function parseAnthropicResponse(json: unknown): ChatResponse {
  const root = (json ?? {}) as {
    content?: Array<{
      type?: string;
      text?: string;
      id?: string;
      name?: string;
      input?: unknown;
    }>;
    stop_reason?: string;
    usage?: { input_tokens?: number; output_tokens?: number };
  };
  if (!Array.isArray(root.content)) throw new ProviderError("bad_response");
  let text = "";
  const toolCalls: ChatToolCall[] = [];
  for (const block of root.content) {
    if (!block || typeof block !== "object") continue;
    if (block.type === "text" && typeof block.text === "string") {
      text += block.text;
    } else if (block.type === "tool_use" && typeof block.name === "string") {
      const args =
        block.input && typeof block.input === "object" && !Array.isArray(block.input)
          ? (block.input as Record<string, unknown>)
          : {};
      toolCalls.push({ id: block.id ?? `toolu_${toolCalls.length}`, name: block.name, args });
    }
  }
  return {
    text,
    toolCalls,
    usage: normalizeUsage(root.usage?.input_tokens, root.usage?.output_tokens, undefined),
    stopReason: root.stop_reason,
  };
}

export async function chatAnthropic(
  request: ChatRequest,
  config: { apiKey: string; model: string; baseUrl?: string; signal?: AbortSignal },
): Promise<ChatResponse> {
  const base = (config.baseUrl ?? ANTHROPIC_DEFAULT_BASE_URL).replace(/\/+$/, "");
  const url = base.endsWith("/v1") ? `${base}/messages` : `${base}/v1/messages`;
  const body = buildAnthropicRequest(request, config.model);
  let result: Awaited<ReturnType<typeof fetchWithLimits>>;
  try {
    result = await fetchWithLimits(
      url,
      {
        method: "POST",
        headers: {
          "x-api-key": config.apiKey,
          "anthropic-version": ANTHROPIC_VERSION,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
      { signal: config.signal ?? request.signal },
    );
  } catch (error) {
    if (error instanceof ProviderNetworkError) {
      throw new ProviderError(/too long/i.test(error.message) ? "timeout" : "network", 504);
    }
    throw error;
  }
  if (!result.ok) throw mapProviderHttpError(result.status, result.text);
  let json: unknown;
  try {
    json = JSON.parse(result.text);
  } catch {
    throw new ProviderError("bad_response");
  }
  return parseAnthropicResponse(json);
}
