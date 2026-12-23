/**
 * Audio helpers for the on-device voice recorder: streaming downsample to
 * 16 kHz, RMS level and a simple energy-based voice-activity detector.
 */

import {
  VOICE_MAX_RECORDING_MS,
  VOICE_NO_SPEECH_MS,
  VOICE_SAMPLE_RATE,
  VOICE_SILENCE_MS,
} from "./models";

export const VAD_FRAME_MS = 20;
export const VAD_FRAME_SAMPLES = Math.round((VOICE_SAMPLE_RATE * VAD_FRAME_MS) / 1000);
export const VAD_SPEECH_RMS = 0.02;
export const VAD_SILENCE_RMS = 0.012;
export const VAD_START_FRAMES = 2;
export const MIN_RECORDING_SAMPLES = Math.round(VOICE_SAMPLE_RATE * 0.15);

/** Streaming linear resampler with a one-sample lookahead. */
export class Resampler {
  private readonly ratio: number;
  private buffer: Float32Array = new Float32Array(0);
  private index = 0;

  constructor(
    private readonly fromRate: number,
    private readonly toRate: number = VOICE_SAMPLE_RATE,
  ) {
    if (fromRate <= 0 || toRate <= 0) throw new Error("Sample rates must be positive.");
    this.ratio = fromRate / toRate;
  }

  process(chunk: Float32Array): Float32Array {
    if (chunk.length === 0) return new Float32Array(0);
    if (this.ratio === 1 && this.buffer.length === 0 && this.index === 0) {
      return chunk.slice();
    }
    const merged = new Float32Array(this.buffer.length + chunk.length);
    merged.set(this.buffer, 0);
    merged.set(chunk, this.buffer.length);
    const out: number[] = [];
    while (this.index + 1 < merged.length) {
      const base = Math.floor(this.index);
      const fraction = this.index - base;
      const a = merged[base] ?? 0;
      const b = merged[base + 1] ?? a;
      out.push(a + (b - a) * fraction);
      this.index += this.ratio;
    }
    const consumed = Math.floor(this.index);
    if (consumed >= merged.length) {
      this.buffer = new Float32Array(0);
      this.index -= merged.length;
    } else {
      this.buffer = merged.slice(consumed);
      this.index -= consumed;
    }
    return Float32Array.from(out);
  }

  /** Emits the final held sample (if any) so output length matches input duration. */
  flush(): Float32Array {
    if (this.buffer.length === 0) return new Float32Array(0);
    const out = this.buffer.slice(0, 1);
    this.buffer = new Float32Array(0);
    this.index = 0;
    return out;
  }
}

/** One-shot resample used by tests and tools; recorder uses the streaming Resampler. */
export function resampleAudio(
  input: Float32Array,
  fromRate: number,
  toRate: number = VOICE_SAMPLE_RATE,
): Float32Array {
  if (fromRate === toRate) return input.slice();
  const length = Math.max(1, Math.round((input.length * toRate) / fromRate));
  const out = new Float32Array(length);
  const ratio = fromRate / toRate;
  for (let i = 0; i < length; i += 1) {
    const position = i * ratio;
    const base = Math.min(input.length - 1, Math.floor(position));
    const next = Math.min(input.length - 1, base + 1);
    const fraction = position - base;
    out[i] = (input[base] ?? 0) + ((input[next] ?? 0) - (input[base] ?? 0)) * fraction;
  }
  return out;
}

export function rms(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i += 1) {
    const value = samples[i] ?? 0;
    sum += value * value;
  }
  return Math.sqrt(sum / samples.length);
}

/** Maps RMS into a 0..1 meter value. */
export function rmsToLevel(value: number): number {
  return Math.max(0, Math.min(1, value * 5));
}

export type VadStopReason = "silence" | "max-duration" | "no-speech";

export type VadFrameResult = {
  started: boolean;
  stop: VadStopReason | null;
};

/** Energy-based VAD: starts after two speech frames, stops after 1.5 s silence or 60 s. */
export class VoiceActivityDetector {
  private elapsedMs = 0;
  private voicedFrames = 0;
  private speechStarted = false;
  private silenceMs = 0;

  get speechDetected(): boolean {
    return this.speechStarted;
  }

  get elapsed(): number {
    return this.elapsedMs;
  }

  processFrame(frameRms: number, frameMs: number = VAD_FRAME_MS): VadFrameResult {
    this.elapsedMs += frameMs;
    if (!this.speechStarted) {
      if (frameRms >= VAD_SPEECH_RMS) {
        this.voicedFrames += 1;
        if (this.voicedFrames >= VAD_START_FRAMES) {
          this.speechStarted = true;
          this.silenceMs = 0;
          if (this.elapsedMs >= VOICE_MAX_RECORDING_MS) return { started: false, stop: "max-duration" };
          return { started: true, stop: null };
        }
      } else {
        this.voicedFrames = 0;
      }
      if (this.elapsedMs >= VOICE_NO_SPEECH_MS) return { started: false, stop: "no-speech" };
      if (this.elapsedMs >= VOICE_MAX_RECORDING_MS) return { started: false, stop: "max-duration" };
      return { started: false, stop: null };
    }
    if (frameRms < VAD_SILENCE_RMS) this.silenceMs += frameMs;
    else this.silenceMs = 0;
    if (this.elapsedMs >= VOICE_MAX_RECORDING_MS) return { started: false, stop: "max-duration" };
    if (this.silenceMs >= VOICE_SILENCE_MS) return { started: false, stop: "silence" };
    return { started: false, stop: null };
  }
}

export function concatFloat32(chunks: readonly Float32Array[]): Float32Array {
  let length = 0;
  for (const chunk of chunks) length += chunk.length;
  const out = new Float32Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}
