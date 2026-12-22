import type { AgentProviderId } from "@/lib/agent-models";
import { chatAnthropic } from "./anthropic";
import { chatGemini } from "./gemini";
import { chatOpenAI } from "./openai";
import { ProviderError, type ChatRequest, type ChatResponse } from "./types";

export * from "./types";
export { buildAnthropicRequest, parseAnthropicResponse } from "./anthropic";
export { buildOpenAIRequest, parseOpenAIResponse } from "./openai";
export { buildGeminiRequest, parseGeminiResponse } from "./gemini";

export type ProviderConfig = {
  provider: AgentProviderId;
  apiKey: string;
  model: string;
  baseUrl?: string;
  signal?: AbortSignal;
};

/** Calls the configured provider. OpenAI-compatible base URLs go through the SSRF guard. */
export async function chatWithProvider(
  request: ChatRequest,
  config: ProviderConfig,
): Promise<ChatResponse> {
  const shared = {
    apiKey: config.apiKey,
    model: config.model,
    baseUrl: config.baseUrl,
    signal: config.signal,
  };
  switch (config.provider) {
    case "anthropic":
      return chatAnthropic(request, shared);
    case "openai":
      return chatOpenAI(request, shared);
    case "gemini":
      return chatGemini(request, shared);
    case "openai_compatible":
      if (!config.baseUrl) throw new ProviderError("invalid_request", 400);
      return chatOpenAI(request, shared, { guard: true });
    default:
      throw new ProviderError("invalid_request", 400);
  }
}
