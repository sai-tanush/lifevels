/** Pure state machine for the voice microphone control. */

export type VoicePhase =
  | "idle"
  | "consent"
  | "loading"
  | "requesting"
  | "listening"
  | "transcribing"
  | "error";

export type VoiceErrorStage = "capability" | "load" | "permission" | "record" | "transcribe";

export type VoiceProgress = {
  percent: number;
  loadedBytes: number;
  totalBytes: number;
  file: string;
};

export type VoiceState = {
  phase: VoicePhase;
  consent: boolean;
  partialFiles: number;
  errorMessage: string | null;
  errorStage: VoiceErrorStage | null;
  errorCode: string | null;
  progress: VoiceProgress | null;
  device: "webgpu" | "wasm" | null;
  slow: boolean;
};

export const INITIAL_VOICE_STATE: VoiceState = {
  phase: "idle",
  consent: false,
  partialFiles: 0,
  errorMessage: null,
  errorStage: null,
  errorCode: null,
  progress: null,
  device: null,
  slow: false,
};

export type VoiceEvent =
  | { type: "NEEDS_CONSENT"; partialFiles: number }
  | { type: "LOAD_START" }
  | { type: "ACCEPT_CONSENT" }
  | { type: "RETRY_LOAD" }
  | { type: "DECLINE_CONSENT" }
  | { type: "PROGRESS"; progress: VoiceProgress }
  | { type: "LOADED"; device: "webgpu" | "wasm" }
  | { type: "REQUEST_PERMISSION" }
  | { type: "LISTENING" }
  | { type: "TRANSCRIBING" }
  | { type: "SLOW" }
  | { type: "DONE" }
  | { type: "CANCEL" }
  | { type: "ERROR"; message: string; stage: VoiceErrorStage; code?: string | null };

const ACTIVE_PHASES: VoicePhase[] = ["consent", "loading", "requesting", "listening", "transcribing"];

export function isVoiceActive(state: VoiceState): boolean {
  return ACTIVE_PHASES.includes(state.phase);
}

export function voiceReducer(state: VoiceState, event: VoiceEvent): VoiceState {
  switch (event.type) {
    case "NEEDS_CONSENT":
      if (state.phase !== "idle" && state.phase !== "error") return state;
      return {
        ...INITIAL_VOICE_STATE,
        phase: "consent",
        consent: true,
        partialFiles: event.partialFiles,
      };
    case "LOAD_START":
      if (state.phase !== "idle" && state.phase !== "error") return state;
      return {
        ...INITIAL_VOICE_STATE,
        phase: "loading",
        consent: false,
        progress: { percent: 0, loadedBytes: 0, totalBytes: 0, file: "" },
      };
    case "ACCEPT_CONSENT":
      if (state.phase !== "consent") return state;
      return {
        ...INITIAL_VOICE_STATE,
        phase: "loading",
        consent: true,
        partialFiles: state.partialFiles,
        progress: { percent: 0, loadedBytes: 0, totalBytes: 0, file: "" },
      };
    case "RETRY_LOAD":
      if (state.phase !== "error") return state;
      return {
        ...INITIAL_VOICE_STATE,
        phase: "loading",
        consent: true,
        progress: { percent: 0, loadedBytes: 0, totalBytes: 0, file: "" },
      };
    case "DECLINE_CONSENT":
      if (state.phase !== "consent" && state.phase !== "loading") return state;
      return { ...INITIAL_VOICE_STATE };
    case "PROGRESS": {
      if (state.phase !== "loading") return state;
      const percent = Math.max(0, Math.min(100, event.progress.percent));
      return { ...state, progress: { ...event.progress, percent } };
    }
    case "LOADED": {
      if (state.phase !== "loading") return state;
      return {
        ...state,
        phase: "requesting",
        device: event.device,
        progress: null,
        consent: false,
      };
    }
    case "REQUEST_PERMISSION":
      if (state.phase !== "requesting" && state.phase !== "loading") return state;
      return { ...state, phase: "requesting" };
    case "LISTENING":
      if (state.phase !== "requesting") return state;
      return { ...state, phase: "listening", errorMessage: null, errorStage: null, errorCode: null };
    case "TRANSCRIBING":
      if (state.phase !== "listening" && state.phase !== "requesting") return state;
      return { ...state, phase: "transcribing", slow: false };
    case "SLOW":
      if (state.phase !== "transcribing") return state;
      return { ...state, slow: true };
    case "DONE":
      return { ...INITIAL_VOICE_STATE, device: state.device };
    case "CANCEL":
      return { ...INITIAL_VOICE_STATE, device: state.device };
    case "ERROR":
      return {
        ...INITIAL_VOICE_STATE,
        phase: "error",
        errorMessage: event.message,
        errorStage: event.stage,
        errorCode: event.code ?? null,
        device: state.device,
      };
    default:
      return state;
  }
}
