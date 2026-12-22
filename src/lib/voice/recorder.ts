"use client";

import {
  concatFloat32,
  rms,
  rmsToLevel,
  Resampler,
  VAD_FRAME_MS,
  VAD_FRAME_SAMPLES,
  VoiceActivityDetector,
  type VadStopReason,
} from "./dsp";
import { VoiceInputError } from "./errors";
import { VOICE_SAMPLE_RATE } from "./models";

export type RecorderStopReason = VadStopReason | "stopped" | "cancelled";

export type RecordingResult = {
  audio: Float32Array;
  durationMs: number;
  reason: RecorderStopReason;
};

export type RecorderCallbacks = {
  onLevel?: (level: number) => void;
  onSpeechStart?: () => void;
  onAutoStop?: (reason: VadStopReason) => void;
};

const WORKLET_SOURCE = `
class PlanvellVoiceCapture extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length > 0) {
      this.port.postMessage(channel.slice());
    }
    return true;
  }
}
registerProcessor("planvell-voice-capture", PlanvellVoiceCapture);
`;

type AudioContextCtor = new () => AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return scope.AudioContext ?? scope.webkitAudioContext ?? null;
}

function mapGetUserMediaError(error: unknown): VoiceInputError {
  const name = error instanceof Error ? error.name : "";
  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return new VoiceInputError(
      "permission-denied",
      "Microphone access is blocked. Allow it in your browser settings and try again.",
    );
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return new VoiceInputError("no-microphone", "No microphone was found.");
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return new VoiceInputError(
      "microphone-busy",
      "The microphone is being used by another app. Close it and try again.",
    );
  }
  return new VoiceInputError(
    "permission-denied",
    "Microphone access is blocked. Allow it in your browser settings and try again.",
  );
}

/**
 * Captures microphone audio, downsamples it to 16 kHz mono and watches energy
 * with a simple VAD. Starts recording immediately on speech and stops itself
 * after 1.5 s of silence or 60 s total.
 */
export class VoiceRecorder {
  private stream: MediaStream | null = null;
  private context: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private worklet: AudioWorkletNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private gain: GainNode | null = null;
  private workletUrl: string | null = null;

  private resampler = new Resampler(VOICE_SAMPLE_RATE, VOICE_SAMPLE_RATE);
  private readonly vad = new VoiceActivityDetector();
  private readonly chunks: Float32Array[] = [];
  private pendingFrame: number[] = [];
  private totalSamples = 0;
  private lastLevelAt = 0;
  private finalized = false;
  private started = false;
  private stopRequested = false;
  private callbacks: RecorderCallbacks = {};

  private readonly resultPromise: Promise<RecordingResult>;
  private resolveResult!: (result: RecordingResult) => void;

  constructor() {
    this.resultPromise = new Promise<RecordingResult>((resolve) => {
      this.resolveResult = resolve;
    });
  }

  whenStopped(): Promise<RecordingResult> {
    return this.resultPromise;
  }

  get active(): boolean {
    return this.started && !this.finalized;
  }

  async start(callbacks: RecorderCallbacks = {}): Promise<void> {
    this.callbacks = callbacks;
    if (typeof window === "undefined" || typeof navigator === "undefined") {
      throw new VoiceInputError("unsupported", "Voice input isn't available in this browser.");
    }
    if (window.isSecureContext !== true) {
      throw new VoiceInputError(
        "insecure-context",
        "Voice input needs a secure (https) connection. Open Planvell over https or localhost.",
      );
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new VoiceInputError("unsupported", "Voice input isn't available in this browser.");
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      throw new VoiceInputError("unsupported", "Voice input isn't available in this browser.");
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      });
    } catch (error) {
      throw mapGetUserMediaError(error);
    }
    if (this.finalized) {
      for (const track of stream.getTracks()) track.stop();
      throw new VoiceInputError("cancelled", "");
    }
    this.stream = stream;
    const context = new Ctor();
    this.context = context;
    this.resamplerReset(context.sampleRate);
    try {
      await context.resume().catch(() => undefined);
      this.source = context.createMediaStreamSource(stream);
      this.gain = context.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(context.destination);
      const usingWorklet = await this.connectWorklet(context);
      if (!usingWorklet) this.connectScriptProcessor(context);
      this.started = true;
      if (this.stopRequested) this.finish("stopped");
    } catch (error) {
      this.cleanupAudio();
      throw error instanceof VoiceInputError
        ? error
        : new VoiceInputError("unsupported", "Voice input couldn't start. Try again.");
    }
  }

  private resamplerReset(sampleRate: number) {
    this.resampler = new Resampler(sampleRate, VOICE_SAMPLE_RATE);
  }

  private async connectWorklet(context: AudioContext): Promise<boolean> {
    if (!context.audioWorklet || typeof AudioWorkletNode === "undefined") return false;
    try {
      const blob = new Blob([WORKLET_SOURCE], { type: "application/javascript" });
      const url = URL.createObjectURL(blob);
      this.workletUrl = url;
      await context.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      this.workletUrl = null;
      const node = new AudioWorkletNode(context, "planvell-voice-capture");
      node.port.onmessage = (event: MessageEvent) => {
        const data: unknown = event.data;
        if (data instanceof Float32Array) this.processChunk(data);
      };
      this.source?.connect(node);
      if (this.gain) node.connect(this.gain);
      this.worklet = node;
      return true;
    } catch {
      if (this.workletUrl) {
        URL.revokeObjectURL(this.workletUrl);
        this.workletUrl = null;
      }
      return false;
    }
  }

  private connectScriptProcessor(context: AudioContext) {
    const processor = context.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (event: AudioProcessingEvent) => {
      const input = event.inputBuffer.getChannelData(0);
      this.processChunk(input.slice());
    };
    this.source?.connect(processor);
    if (this.gain) processor.connect(this.gain);
    this.processor = processor;
  }

  private processChunk(raw: Float32Array) {
    if (this.finalized) return;
    let down: Float32Array;
    try {
      down = this.resampler.process(raw);
    } catch {
      return;
    }
    if (down.length === 0) return;
    this.chunks.push(down);
    this.totalSamples += down.length;
    for (let i = 0; i < down.length; i += 1) {
      this.pendingFrame.push(down[i] ?? 0);
      if (this.pendingFrame.length >= VAD_FRAME_SAMPLES) {
        const frame = Float32Array.from(this.pendingFrame.slice(0, VAD_FRAME_SAMPLES));
        this.pendingFrame = this.pendingFrame.slice(VAD_FRAME_SAMPLES);
        this.processFrame(frame);
        if (this.finalized) return;
      }
    }
  }

  private processFrame(frame: Float32Array) {
    const frameRms = rms(frame);
    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    if (now - this.lastLevelAt >= 50) {
      this.lastLevelAt = now;
      this.callbacks.onLevel?.(rmsToLevel(frameRms));
    }
    const result = this.vad.processFrame(frameRms, VAD_FRAME_MS);
    if (result.started) this.callbacks.onSpeechStart?.();
    if (result.stop) {
      this.callbacks.onAutoStop?.(result.stop);
      this.finish(result.stop);
    }
  }

  stop() {
    if (this.finalized) return;
    if (!this.started) {
      this.stopRequested = true;
      return;
    }
    this.finish("stopped");
  }

  cancel() {
    if (this.finalized) return;
    this.stopRequested = true;
    this.finish("cancelled");
  }

  private finish(reason: RecorderStopReason) {
    if (this.finalized) return;
    this.finalized = true;
    this.callbacks.onLevel?.(0);
    this.cleanupAudio();
    const audio = concatFloat32(this.chunks);
    this.resolveResult({
      audio,
      durationMs: Math.round((this.totalSamples / VOICE_SAMPLE_RATE) * 1000),
      reason,
    });
  }

  private cleanupAudio() {
    try {
      this.worklet?.disconnect();
      this.worklet?.port.close();
    } catch {
      // ignore cleanup errors
    }
    try {
      this.processor?.disconnect();
    } catch {
      // ignore cleanup errors
    }
    try {
      this.source?.disconnect();
    } catch {
      // ignore cleanup errors
    }
    try {
      this.gain?.disconnect();
    } catch {
      // ignore cleanup errors
    }
    this.worklet = null;
    this.processor = null;
    this.source = null;
    this.gain = null;
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    if (this.context) {
      void this.context.close().catch(() => undefined);
      this.context = null;
    }
    if (this.workletUrl) {
      URL.revokeObjectURL(this.workletUrl);
      this.workletUrl = null;
    }
  }
}
