/** Shared voice-input constants. Safe to import on the server and in the browser. */

export const VOICE_ENGINES = ["on-device", "browser", "off"] as const;
export type VoiceEngine = (typeof VOICE_ENGINES)[number];

export const VOICE_LANGUAGES = ["auto", "en", "hi"] as const;
export type VoiceLanguage = (typeof VOICE_LANGUAGES)[number];

export const VOICE_MODEL_IDS = [
  "whisper-tiny",
  "whisper-base",
  "whisper-small",
  "moonshine-tiny",
] as const;
export type VoiceModelId = (typeof VOICE_MODEL_IDS)[number];

export const DEFAULT_VOICE_ENGINE: VoiceEngine = "on-device";
export const DEFAULT_VOICE_MODEL: VoiceModelId = "whisper-base";
export const DEFAULT_VOICE_LANGUAGE: VoiceLanguage = "auto";
export const DEFAULT_VOICE_AUTO_SEND = false;

export const VOICE_SETTING_KEYS = {
  engine: "voice.engine",
  model: "voice.model",
  language: "voice.language",
  autoSend: "voice.auto_send",
} as const;

export const VOICE_SILENCE_MS = 1500;
export const VOICE_MAX_RECORDING_MS = 60_000;
export const VOICE_NO_SPEECH_MS = 10_000;
export const VOICE_SLOW_TRANSCRIBE_MS = 8_000;
export const VOICE_SAMPLE_RATE = 16_000;
export const VOICE_WASM_FALLBACK_LABEL = "wasm";
export const STT_CACHE_NAME = "transformers-cache";

export type VoiceSettings = {
  engine: VoiceEngine;
  model: VoiceModelId;
  language: VoiceLanguage;
  autoSend: boolean;
};

export type VoiceModelDefinition = {
  id: VoiceModelId;
  label: string;
  repository: string;
  description: string;
  /** Exact sum of the quantised model files (bytes) fetched on first use. */
  downloadBytes: number;
  englishOnly: boolean;
  languages: string;
  licence: string;
  /** Only the default model can be redirected with NEXT_PUBLIC_STT_MODEL_ID. */
  honorsModelIdOverride: boolean;
};

export const VOICE_MODELS: Record<VoiceModelId, VoiceModelDefinition> = {
  "whisper-tiny": {
    id: "whisper-tiny",
    label: "Whisper Tiny (fastest)",
    repository: "onnx-community/whisper-tiny",
    description: "Smallest download. Best for short commands in English or Hindi.",
    downloadBytes: 43_613_734,
    englishOnly: false,
    languages: "99 languages including English and Hindi",
    licence: "Whisper MIT; ONNX conversion on Hugging Face",
    honorsModelIdOverride: false,
  },
  "whisper-base": {
    id: "whisper-base",
    label: "Whisper Base (recommended)",
    repository: "onnx-community/whisper-base",
    description: "Balanced speed and accuracy for English and Hinglish.",
    downloadBytes: 79_664_191,
    englishOnly: false,
    languages: "99 languages including English and Hindi",
    licence: "Whisper MIT; ONNX conversion Apache-2.0",
    honorsModelIdOverride: true,
  },
  "whisper-small": {
    id: "whisper-small",
    label: "Whisper Small (best accuracy)",
    repository: "onnx-community/whisper-small",
    description: "Most accurate, much larger download and slower on older devices.",
    downloadBytes: 251_846_613,
    englishOnly: false,
    languages: "99 languages including English and Hindi",
    licence: "Whisper MIT; ONNX conversion on Hugging Face",
    honorsModelIdOverride: false,
  },
  "moonshine-tiny": {
    id: "moonshine-tiny",
    label: "Moonshine Tiny (fast, English only)",
    repository: "onnx-community/moonshine-tiny-ONNX",
    description: "Fast English-only model. It can't understand Hindi or Hinglish.",
    downloadBytes: 32_079_632,
    englishOnly: true,
    languages: "English only",
    licence: "MIT",
    honorsModelIdOverride: false,
  },
};

export const VOICE_ENGINE_LABELS: Record<VoiceEngine, string> = {
  "on-device": "On this device (private, recommended)",
  browser: "Browser speech service (Chrome sends audio to Google)",
  off: "Off",
};

export const VOICE_LANGUAGE_LABELS: Record<VoiceLanguage, string> = {
  auto: "Auto (detect language)",
  en: "English",
  hi: "Hindi",
};

export const DEFAULT_VOICE_SETTINGS: VoiceSettings = {
  engine: DEFAULT_VOICE_ENGINE,
  model: DEFAULT_VOICE_MODEL,
  language: DEFAULT_VOICE_LANGUAGE,
  autoSend: DEFAULT_VOICE_AUTO_SEND,
};

export function isVoiceEngine(value: unknown): value is VoiceEngine {
  return typeof value === "string" && (VOICE_ENGINES as readonly string[]).includes(value);
}

export function isVoiceLanguage(value: unknown): value is VoiceLanguage {
  return typeof value === "string" && (VOICE_LANGUAGES as readonly string[]).includes(value);
}

export function isVoiceModelId(value: unknown): value is VoiceModelId {
  return typeof value === "string" && (VOICE_MODEL_IDS as readonly string[]).includes(value);
}

export function formatDownloadSize(bytes: number): string {
  const mib = bytes / 1_048_576;
  return `${mib.toFixed(2)} MiB`;
}

export function approximateMegabytes(bytes: number): number {
  return Math.max(1, Math.floor(bytes / 1_048_576));
}

/** Parse settings rows into valid voice settings, falling back to defaults. */
export function parseVoiceSettings(map: Record<string, string | undefined>): VoiceSettings {
  const engine = map[VOICE_SETTING_KEYS.engine];
  const model = map[VOICE_SETTING_KEYS.model];
  const language = map[VOICE_SETTING_KEYS.language];
  const autoSend = map[VOICE_SETTING_KEYS.autoSend];
  return {
    engine: isVoiceEngine(engine) ? engine : DEFAULT_VOICE_ENGINE,
    model: isVoiceModelId(model) ? model : DEFAULT_VOICE_MODEL,
    language: isVoiceLanguage(language) ? language : DEFAULT_VOICE_LANGUAGE,
    autoSend: autoSend === "true",
  };
}
