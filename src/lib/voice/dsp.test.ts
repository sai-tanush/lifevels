import { describe, expect, it } from "vitest";
import {
  concatFloat32,
  Resampler,
  resampleAudio,
  rms,
  rmsToLevel,
  VAD_FRAME_MS,
  VAD_FRAME_SAMPLES,
  VAD_SPEECH_RMS,
  VoiceActivityDetector,
} from "./dsp";

function sine(frequency: number, sampleRate: number, seconds: number): Float32Array {
  const length = Math.round(sampleRate * seconds);
  const out = new Float32Array(length);
  for (let i = 0; i < length; i += 1) {
    out[i] = Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 0.5;
  }
  return out;
}

function zeroCrossings(samples: Float32Array): number {
  let count = 0;
  for (let i = 1; i < samples.length; i += 1) {
    if ((samples[i - 1] ?? 0) <= 0 && (samples[i] ?? 0) > 0) count += 1;
  }
  return count;
}

describe("Resampler", () => {
  it("downsamples 48 kHz to 16 kHz and preserves the tone", () => {
    const input = sine(440, 48_000, 0.5);
    const resampler = new Resampler(48_000, 16_000);
    const chunks: Float32Array[] = [];
    for (let offset = 0; offset < input.length; offset += 128) {
      chunks.push(resampler.process(input.slice(offset, offset + 128)));
    }
    chunks.push(resampler.flush());
    const output = concatFloat32(chunks);
    expect(Math.abs(output.length - 8_000)).toBeLessThan(4);
    const seconds = output.length / 16_000;
    const cycles = zeroCrossings(output);
    const estimatedHz = cycles / seconds;
    expect(estimatedHz).toBeGreaterThan(430);
    expect(estimatedHz).toBeLessThan(450);
  });

  it("passes through matching rates", () => {
    const input = sine(220, 16_000, 0.1);
    const resampler = new Resampler(16_000, 16_000);
    const first = resampler.process(input);
    expect(first.length).toBe(input.length);
    expect(resampler.flush().length).toBe(0);
  });

  it("matches the one-shot helper closely", () => {
    const input = sine(330, 44_100, 0.2);
    const streaming = resampleAudio(input, 44_100, 16_000);
    const resampler = new Resampler(44_100, 16_000);
    const chunked = concatFloat32([
      resampler.process(input.slice(0, 1000)),
      resampler.process(input.slice(1000)),
      resampler.flush(),
    ]);
    expect(Math.abs(chunked.length - streaming.length)).toBeLessThan(3);
    expect(Math.abs((chunked[100] ?? 0) - (streaming[100] ?? 0))).toBeLessThan(0.01);
  });

  it("rejects bad sample rates", () => {
    expect(() => new Resampler(0, 16_000)).toThrow();
  });
});

describe("VAD maths", () => {
  it("computes RMS and a 0..1 level", () => {
    const samples = Float32Array.from([0.5, -0.5, 0.5, -0.5]);
    expect(rms(samples)).toBeCloseTo(0.5, 5);
    expect(rms(new Float32Array(0))).toBe(0);
    expect(rmsToLevel(0)).toBe(0);
    expect(rmsToLevel(0.1)).toBeCloseTo(0.5, 5);
    expect(rmsToLevel(2)).toBe(1);
  });

  it("starts after two speech frames and stops after 1.5 s of silence", () => {
    const vad = new VoiceActivityDetector();
    expect(vad.processFrame(0.001).started).toBe(false);
    expect(vad.processFrame(VAD_SPEECH_RMS).started).toBe(false);
    expect(vad.processFrame(VAD_SPEECH_RMS).started).toBe(true);
    expect(vad.speechDetected).toBe(true);
    for (let i = 0; i < 74; i += 1) {
      expect(vad.processFrame(0.001, VAD_FRAME_MS).stop).toBeNull();
    }
    const stop = vad.processFrame(0.001, VAD_FRAME_MS);
    expect(stop.stop).toBe("silence");
    expect(vad.elapsed).toBe(78 * VAD_FRAME_MS);
  });

  it("resets silence when speech resumes", () => {
    const vad = new VoiceActivityDetector();
    vad.processFrame(VAD_SPEECH_RMS);
    vad.processFrame(VAD_SPEECH_RMS);
    for (let i = 0; i < 60; i += 1) expect(vad.processFrame(0.001).stop).toBeNull();
    expect(vad.processFrame(0.05).stop).toBeNull();
    for (let i = 0; i < 74; i += 1) expect(vad.processFrame(0.001).stop).toBeNull();
    expect(vad.processFrame(0.001).stop).toBe("silence");
  });

  it("stops with no-speech after 10 s of silence", () => {
    const vad = new VoiceActivityDetector();
    let stopped: string | null = null;
    for (let i = 0; i < 500; i += 1) {
      const result = vad.processFrame(0.001);
      if (result.stop) {
        stopped = result.stop;
        break;
      }
    }
    expect(stopped).toBe("no-speech");
  });

  it("hard caps recordings at 60 s", () => {
    const vad = new VoiceActivityDetector();
    let stopped: string | null = null;
    for (let i = 0; i < 3000; i += 1) {
      const result = vad.processFrame(0.05);
      if (result.stop) {
        stopped = result.stop;
        break;
      }
    }
    expect(stopped).toBe("max-duration");
    expect(vad.elapsed).toBe(60_000);
  });

  it("frame size matches 20 ms at 16 kHz", () => {
    expect(VAD_FRAME_SAMPLES).toBe(320);
  });
});
