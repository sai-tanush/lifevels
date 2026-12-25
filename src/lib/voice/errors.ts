/** Plain-language voice errors shared by the recorder, worker client and UI. */

export type VoiceErrorCode =
  | "insecure-context"
  | "permission-denied"
  | "no-microphone"
  | "microphone-busy"
  | "unsupported"
  | "no-speech"
  | "out-of-memory"
  | "model-download-failed"
  | "model-load-failed"
  | "transcription-failed"
  | "cancelled";

export class VoiceInputError extends Error {
  readonly code: VoiceErrorCode;

  constructor(code: VoiceErrorCode, message: string) {
    super(message);
    this.name = "VoiceInputError";
    this.code = code;
  }
}

export function voiceErrorMessage(code: VoiceErrorCode): string {
  switch (code) {
    case "insecure-context":
      return "Voice input needs a secure (https) connection. Open Lifevels over https or localhost.";
    case "permission-denied":
      return "Microphone access is blocked. Allow it in your browser settings and try again.";
    case "no-microphone":
      return "No microphone was found.";
    case "microphone-busy":
      return "The microphone is being used by another app. Close it and try again.";
    case "unsupported":
      return "Voice input isn't available in this browser. Choose Browser speech service in Settings → Agent if it's supported.";
    case "no-speech":
      return "I didn't hear anything. Tap the mic and try again.";
    case "out-of-memory":
      return "There isn't enough memory to run this voice model. Try a smaller model in Settings → Agent.";
    case "model-download-failed":
      return "The voice model couldn't be downloaded. Check your connection and try again.";
    case "model-load-failed":
      return "The voice model couldn't be loaded. Try again or choose a smaller model.";
    case "transcription-failed":
      return "Voice transcription failed. Try again.";
    case "cancelled":
      return "";
    default:
      return "Voice input stopped. Try again.";
  }
}

export function toVoiceError(error: unknown): VoiceInputError {
  if (error instanceof VoiceInputError) return error;
  const message = error instanceof Error ? error.message : "";
  if (/out of memory|\boom\b|allocation|array buffer/i.test(message)) {
    return new VoiceInputError("out-of-memory", voiceErrorMessage("out-of-memory"));
  }
  if (/not allowed|permission|denied/i.test(message)) {
    return new VoiceInputError("permission-denied", voiceErrorMessage("permission-denied"));
  }
  if (/not found|no device|devices not found/i.test(message)) {
    return new VoiceInputError("no-microphone", voiceErrorMessage("no-microphone"));
  }
  if (/could not locate file|404|network|fetch/i.test(message)) {
    return new VoiceInputError("model-download-failed", voiceErrorMessage("model-download-failed"));
  }
  return new VoiceInputError("transcription-failed", voiceErrorMessage("transcription-failed"));
}
