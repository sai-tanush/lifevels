import type { VoiceModelId } from "./models";
import { VOICE_MODELS } from "./models";

export const DEFAULT_STT_MODEL_HOST = "https://huggingface.co/";

export type VoiceModelEnvInput = {
  host?: string;
  modelId?: string;
};

export type VoiceModelEnv = {
  /** Normalised base URL ending with a slash. */
  host: string;
  /** Optional repository override for the default (Base) model. */
  modelIdOverride: string | null;
  customHost: boolean;
};

const MODEL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]*\/[A-Za-z0-9][A-Za-z0-9._-]*$/;

export function normalizeVoiceHost(raw: string | undefined): string {
  const value = raw?.trim() ?? "";
  if (!value) return DEFAULT_STT_MODEL_HOST;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return DEFAULT_STT_MODEL_HOST;
    if (url.username || url.password) return DEFAULT_STT_MODEL_HOST;
    if (url.protocol === "http:") {
      const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
      if (!local) return DEFAULT_STT_MODEL_HOST;
    }
    const path = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
    return `${url.origin}${path}`;
  } catch {
    return DEFAULT_STT_MODEL_HOST;
  }
}

export function parseVoiceModelEnv(input: VoiceModelEnvInput): VoiceModelEnv {
  const host = normalizeVoiceHost(input.host);
  const candidate = input.modelId?.trim() ?? "";
  const modelIdOverride =
    MODEL_ID_PATTERN.test(candidate) && !candidate.includes("..") ? candidate : null;
  return {
    host,
    modelIdOverride,
    customHost: host !== DEFAULT_STT_MODEL_HOST,
  };
}

export function getVoiceModelEnv(): VoiceModelEnv {
  return parseVoiceModelEnv({
    host: process.env.NEXT_PUBLIC_STT_MODEL_HOST,
    modelId: process.env.NEXT_PUBLIC_STT_MODEL_ID,
  });
}

/** The repository id used for a selected model, honouring the env override for Base. */
export function resolveVoiceModelRepository(model: VoiceModelId, env: VoiceModelEnv): string {
  const definition = VOICE_MODELS[model];
  if (definition.honorsModelIdOverride && env.modelIdOverride) return env.modelIdOverride;
  return definition.repository;
}
