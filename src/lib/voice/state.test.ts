import { describe, expect, it } from "vitest";
import { INITIAL_VOICE_STATE, isVoiceActive, voiceReducer } from "./state";

describe("voice state machine", () => {
  it("follows consent -> download -> listening -> transcribing -> done", () => {
    let state = INITIAL_VOICE_STATE;
    expect(isVoiceActive(state)).toBe(false);
    state = voiceReducer(state, { type: "NEEDS_CONSENT", partialFiles: 2 });
    expect(state.phase).toBe("consent");
    expect(state.consent).toBe(true);
    expect(state.partialFiles).toBe(2);
    expect(isVoiceActive(state)).toBe(true);
    state = voiceReducer(state, { type: "ACCEPT_CONSENT" });
    expect(state.phase).toBe("loading");
    expect(state.progress?.percent).toBe(0);
    state = voiceReducer(state, {
      type: "PROGRESS",
      progress: { percent: 42.5, loadedBytes: 10, totalBytes: 20, file: "config.json" },
    });
    expect(state.progress?.percent).toBe(42.5);
    state = voiceReducer(state, { type: "LOADED", device: "webgpu" });
    expect(state.phase).toBe("requesting");
    expect(state.device).toBe("webgpu");
    expect(state.consent).toBe(false);
    state = voiceReducer(state, { type: "LISTENING" });
    expect(state.phase).toBe("listening");
    state = voiceReducer(state, { type: "TRANSCRIBING" });
    expect(state.phase).toBe("transcribing");
    expect(state.slow).toBe(false);
    state = voiceReducer(state, { type: "SLOW" });
    expect(state.slow).toBe(true);
    state = voiceReducer(state, { type: "DONE" });
    expect(state.phase).toBe("idle");
    expect(state.device).toBe("webgpu");
    expect(isVoiceActive(state)).toBe(false);
  });

  it("ignores events that do not apply to the current phase", () => {
    let state = INITIAL_VOICE_STATE;
    state = voiceReducer(state, { type: "LISTENING" });
    expect(state).toEqual(INITIAL_VOICE_STATE);
    state = voiceReducer(state, { type: "LOADED", device: "wasm" });
    expect(state).toEqual(INITIAL_VOICE_STATE);
    state = voiceReducer(state, { type: "DONE" });
    expect(state).toEqual(INITIAL_VOICE_STATE);
    state = voiceReducer(state, { type: "PROGRESS", progress: { percent: 1, loadedBytes: 1, totalBytes: 2, file: "x" } });
    expect(state).toEqual(INITIAL_VOICE_STATE);
  });

  it("clamps progress and keeps only loading progress", () => {
    let state = voiceReducer(INITIAL_VOICE_STATE, { type: "LOAD_START" });
    state = voiceReducer(state, {
      type: "PROGRESS",
      progress: { percent: 120, loadedBytes: 10, totalBytes: 10, file: "a" },
    });
    expect(state.progress?.percent).toBe(100);
    state = voiceReducer(state, { type: "LOADED", device: "wasm" });
    state = voiceReducer(state, {
      type: "PROGRESS",
      progress: { percent: 50, loadedBytes: 5, totalBytes: 10, file: "a" },
    });
    expect(state.progress).toBeNull();
  });

  it("errors carry a plain message and can be retried", () => {
    let state = voiceReducer(INITIAL_VOICE_STATE, { type: "LOAD_START" });
    state = voiceReducer(state, {
      type: "ERROR",
      message: "The voice model couldn't be downloaded.",
      stage: "load",
      code: "model-download-failed",
    });
    expect(state.phase).toBe("error");
    expect(state.errorStage).toBe("load");
    expect(state.errorCode).toBe("model-download-failed");
    expect(isVoiceActive(state)).toBe(false);
    state = voiceReducer(state, { type: "RETRY_LOAD" });
    expect(state.phase).toBe("loading");
    expect(state.consent).toBe(true);
    expect(state.errorMessage).toBeNull();
  });

  it("cancels from every active phase", () => {
    const active = [
      voiceReducer(INITIAL_VOICE_STATE, { type: "NEEDS_CONSENT", partialFiles: 0 }),
      voiceReducer(INITIAL_VOICE_STATE, { type: "LOAD_START" }),
      voiceReducer(
        voiceReducer(INITIAL_VOICE_STATE, { type: "LOAD_START" }),
        { type: "LOADED", device: "wasm" },
      ),
      voiceReducer(
        voiceReducer(INITIAL_VOICE_STATE, { type: "LOAD_START" }),
        { type: "LOADED", device: "wasm" },
      ),
    ];
    for (const state of active) {
      const cancelled = voiceReducer(state, { type: "CANCEL" });
      expect(cancelled.phase).toBe("idle");
      expect(cancelled.consent).toBe(false);
    }
  });

  it("allows auto-stop before the listening state is announced", () => {
    let state = voiceReducer(INITIAL_VOICE_STATE, { type: "LOAD_START" });
    state = voiceReducer(state, { type: "LOADED", device: "wasm" });
    state = voiceReducer(state, { type: "TRANSCRIBING" });
    expect(state.phase).toBe("transcribing");
    state = voiceReducer(state, { type: "LISTENING" });
    expect(state.phase).toBe("transcribing");
  });
});
