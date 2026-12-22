/** Shared (client + server) labels and suggestions for the in-app agent model. */

export const AGENT_PROVIDERS = ["anthropic", "openai", "gemini", "openai_compatible"] as const;
export type AgentProviderId = (typeof AGENT_PROVIDERS)[number];

export const AGENT_PROVIDER_LABELS: Record<AgentProviderId, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  gemini: "Google Gemini",
  openai_compatible: "OpenAI-compatible",
};

export const AGENT_MODEL_SUGGESTIONS: Record<AgentProviderId, string[]> = {
  anthropic: ["claude-sonnet-5", "claude-opus-5", "claude-haiku-5-5"],
  openai: ["gpt-5.2", "gpt-5.4-mini", "gpt-4.1"],
  gemini: ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.5-pro"],
  openai_compatible: ["deepseek-chat", "openai/gpt-4o-mini", "llama3.1"],
};

export const AGENT_BASE_URL_PLACEHOLDERS: Record<AgentProviderId, string> = {
  anthropic: "https://api.anthropic.com",
  openai: "https://api.openai.com/v1",
  gemini: "https://generativelanguage.googleapis.com",
  openai_compatible: "https://openrouter.ai/api/v1",
};

export const AGENT_DAILY_CAP_DEFAULT = 100;
export const AGENT_DAILY_CAP_MAX = 1000;

export const AGENT_MODEL_KEYS = {
  provider: "agent.provider",
  model: "agent.model",
  baseUrl: "agent.base_url",
  dailyCap: "agent.daily_cap",
  enabled: "agent.enabled",
  keyEnc: "agent.key_enc",
  keyLast4: "agent.key_last4",
  voiceLanguage: "agent.voice_language",
} as const;

export const AGENT_VOICE_PRIVACY_NOTE =
  "Your browser's speech service may send audio to its provider (Chrome uses Google).";

export function isAgentProviderId(value: string): value is AgentProviderId {
  return (AGENT_PROVIDERS as readonly string[]).includes(value);
}
