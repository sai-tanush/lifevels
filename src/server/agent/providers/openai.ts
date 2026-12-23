import {
  mapProviderHttpError,
  normalizeUsage,
  ProviderError,
  type ChatRequest,
  type ChatResponse,
  type ChatToolCall,
} from "./types";
import { fetchWithLimits } from "../ssrf";

export const OPENAI_DEFAULT_BASE_URL = "https://api.openai.com/v1";

/**
 * Pure mapping from our chat request to OpenAI Chat Completions.
 * Verified against https://platform.openai.com/docs/api-reference/chat/create:
 * role system/user/assistant/tool, assistant.tool_calls[].function.arguments is a
 * JSON string, tool message uses tool_call_id, tools are { type: "function", function }.
 */
export function buildOpenAIRequest(
  request: ChatRequest,
  model: string,
): Record<string, unknown> {
  const messages: Array<Record<string, unknown>> = [
    { role: "system", content: request.system },
  ];
  for (const message of request.messages) {
    if (message.role === "user") {
      messages.push({ role: "user", content: message.content });
    } else if (message.role === "assistant") {
      const toolCalls = message.toolCalls ?? [];
      const row: Record<string, unknown> = {
        role: "assistant",
        content: toolCalls.length > 0 ? message.content || null : message.content,
      };
      if (toolCalls.length > 0) {
        row.tool_calls = toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
        }));
      }
      messages.push(row);
    } else {
      messages.push({
        role: "tool",
        tool_call_id: message.toolCallId,
        content: message.content,
      });
    }
  }
  const body: Record<string, unknown> = { model, messages, temperature: 0 };
  if (request.tools.length > 0) {
    body.tools = request.tools.map((tool) => ({
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: tool.inputSchema,
      },
    }));
    body.tool_choice = "auto";
  }
  return body;
}

function tryJsonObject(text: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(text);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Repairs the small JSON mistakes small models make in tool arguments. */
export function repairToolArgumentsText(raw: string): string {
  let text = raw.trim();
  const fenced = text.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  if (fenced) text = fenced[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start > 0 || (end !== -1 && end < text.length - 1)) {
    if (start !== -1 && end > start) text = text.slice(start, end + 1);
  }
  text = text
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\/\/[^\n\r]*$/gm, "")
    .replace(/,\s*([}\]])/g, "$1");
  // Unquoted object keys: {amount: 450, note: "lunch"}.
  text = text.replace(/([{,]\s*)([A-Za-z_][A-Za-z0-9_]*)\s*:/g, '$1"$2":');
  // Simple single-quoted strings: {'amount': '450'}.
  if (!text.includes('"') || /:\s*'[^']*'/.test(text) || /'\s*:/.test(text)) {
    text = text.replace(/'([^']*)'/g, (_match, inner: string) =>
      `"${inner.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`,
    );
  }
  return text;
}

/** Parses OpenAI tool_calls[].function.arguments, repairing slightly malformed JSON. */
export function parseToolArguments(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    return raw as Record<string, unknown>;
  }
  if (typeof raw !== "string" || !raw.trim()) return {};
  const direct = tryJsonObject(raw.trim());
  if (direct) return direct;
  const repaired = tryJsonObject(repairToolArgumentsText(raw));
  return repaired ?? {};
}

const parseArguments = parseToolArguments;

/** Pure parsing of an OpenAI Chat Completions response. */
export function parseOpenAIResponse(json: unknown): ChatResponse {
  const root = (json ?? {}) as {
    choices?: Array<{
      finish_reason?: string;
      message?: {
        content?: string | null;
        tool_calls?: Array<{
          id?: string;
          type?: string;
          function?: { name?: string; arguments?: unknown };
        }>;
      };
    }>;
    usage?: {
      prompt_tokens?: number;
      completion_tokens?: number;
      total_tokens?: number;
    };
  };
  const choice = root.choices?.[0];
  const message = choice?.message;
  if (!message) throw new ProviderError("bad_response");
  const toolCalls: ChatToolCall[] = (message.tool_calls ?? [])
    .filter((call) => call && call.function && typeof call.function.name === "string")
    .map((call, index) => ({
      id: call.id ?? `call_${index}`,
      name: call.function?.name ?? "",
      args: parseArguments(call.function?.arguments),
    }));
  return {
    text: typeof message.content === "string" ? message.content : "",
    toolCalls,
    usage: normalizeUsage(
      root.usage?.prompt_tokens,
      root.usage?.completion_tokens,
      root.usage?.total_tokens,
    ),
    stopReason: choice?.finish_reason,
  };
}

export type ChatCompletionOptions = {
  baseUrl?: string;
  /** True for user-supplied base URLs (applies the SSRF guard). */
  guard?: boolean;
};

export async function chatOpenAI(
  request: ChatRequest,
  config: { apiKey: string; model: string; baseUrl?: string; signal?: AbortSignal },
  options: ChatCompletionOptions = {},
): Promise<ChatResponse> {
  const base = (options.baseUrl ?? config.baseUrl ?? OPENAI_DEFAULT_BASE_URL).replace(/\/+$/, "");
  const url = `${base}/chat/completions`;
  const body = buildOpenAIRequest(request, config.model);
  let result: Awaited<ReturnType<typeof fetchWithLimits>>;
  try {
    result = await fetchWithLimits(
      url,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${config.apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      },
      { signal: config.signal ?? request.signal, guard: options.guard },
    );
  } catch (error) {
    if (error instanceof ProviderError || error instanceof Error) {
      if (error.name === "ProviderNetworkError") {
        throw new ProviderError(/too long/i.test(error.message) ? "timeout" : "network", 504);
      }
      throw error;
    }
    throw new ProviderError("network", 504);
  }
  if (!result.ok) throw mapProviderHttpError(result.status, result.text);
  let json: unknown;
  try {
    json = JSON.parse(result.text);
  } catch {
    throw new ProviderError("bad_response");
  }
  return parseOpenAIResponse(json);
}

