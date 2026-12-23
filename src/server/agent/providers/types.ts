export type AgentToolSpec = {
  name: string;
  description: string;
  inputSchema: Record<string, unknown>;
};

export type ChatToolCall = {
  id: string;
  name: string;
  args: Record<string, unknown>;
};

export type ChatMessage =
  | { role: "user"; content: string }
  | { role: "assistant"; content: string; toolCalls?: ChatToolCall[] }
  | { role: "tool"; toolCallId: string; name: string; content: string };

export type ChatRequest = {
  system: string;
  messages: ChatMessage[];
  tools: AgentToolSpec[];
  signal?: AbortSignal;
  maxTokens?: number;
};

export type ChatUsage = {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
};

export type ChatResponse = {
  text: string;
  toolCalls: ChatToolCall[];
  usage: ChatUsage;
  stopReason?: string;
};

export type ProviderCallConfig = {
  apiKey: string;
  model: string;
  /** Tests may override the official endpoint; user-supplied only for openai_compatible. */
  baseUrl?: string;
  signal?: AbortSignal;
};

export type ProviderErrorCode =
  | "invalid_key"
  | "rate_limited"
  | "model_not_found"
  | "no_tool_support"
  | "network"
  | "timeout"
  | "bad_response"
  | "invalid_request"
  | "provider_error";

const MESSAGES: Record<ProviderErrorCode, string> = {
  invalid_key: "The provider said the key is invalid.",
  rate_limited: "The provider is rate limiting requests. Try again shortly.",
  model_not_found: "The provider said this model wasn't found.",
  no_tool_support: "This model doesn't support tools. Choose a model that supports tool calling.",
  network: "Couldn't reach the provider.",
  timeout: "The provider took too long to answer.",
  bad_response: "The provider sent an unexpected response.",
  invalid_request: "The provider rejected the request.",
  provider_error: "The provider returned an error.",
};

export class ProviderError extends Error {
  readonly code: ProviderErrorCode;
  readonly status: number;

  constructor(code: ProviderErrorCode, status = 502) {
    super(MESSAGES[code]);
    this.name = "ProviderError";
    this.code = code;
    this.status = status;
  }
}

export function isProviderError(error: unknown): error is ProviderError {
  return error instanceof ProviderError;
}

const TOOL_SUPPORT_PATTERN =
  /(does not support tools|doesn't support tools|tool use is not supported|tools? (?:is|are) not supported|function calling is not supported|no tools? support|tool_choice.*(?:not supported|unsupported)|tools.*(?:not supported|unsupported))/i;

export function mapProviderHttpError(status: number, bodyText: string): ProviderError {
  const body = bodyText.toLowerCase();
  if (status === 401 || status === 403) return new ProviderError("invalid_key", 401);
  if (status === 429) return new ProviderError("rate_limited", 429);
  if (status === 404) return new ProviderError("model_not_found", 404);
  if (TOOL_SUPPORT_PATTERN.test(body)) return new ProviderError("no_tool_support", 422);
  if (
    status === 400 &&
    /(model|deployment).*(not found|does not exist|doesn't exist|unknown)/i.test(body)
  ) {
    return new ProviderError("model_not_found", 404);
  }
  if (status === 400 || status === 422) return new ProviderError("invalid_request", 400);
  return new ProviderError("provider_error", status >= 500 ? 502 : 400);
}

export function emptyUsage(): ChatUsage {
  return { inputTokens: 0, outputTokens: 0, totalTokens: 0 };
}

export function normalizeUsage(
  inputTokens: unknown,
  outputTokens: unknown,
  totalTokens: unknown,
): ChatUsage {
  const input = typeof inputTokens === "number" && Number.isFinite(inputTokens) ? inputTokens : 0;
  const output =
    typeof outputTokens === "number" && Number.isFinite(outputTokens) ? outputTokens : 0;
  const total =
    typeof totalTokens === "number" && Number.isFinite(totalTokens) && totalTokens > 0
      ? totalTokens
      : input + output;
  return { inputTokens: input, outputTokens: output, totalTokens: total };
}
