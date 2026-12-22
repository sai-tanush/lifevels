import { describe, expect, it, vi } from "vitest";
import type { SttOutboundMessage, SttRawProgress } from "./protocol";
import {
  classifySttError,
  SttWorkerCore,
  type CreateSttPipeline,
  type SttPipeline,
} from "./worker-core";

function collect() {
  const messages: SttOutboundMessage[] = [];
  return {
    messages,
    emit: (message: SttOutboundMessage) => {
      messages.push(message);
    },
  };
}

const basePipeline: SttPipeline = async () => ({ text: " add a task " });

describe("SttWorkerCore protocol with a mocked pipeline", () => {
  it("loads a model, reports aggregated progress and transcribes audio", async () => {
    const progress: SttRawProgress[] = [
      { status: "initiate", file: "config.json" },
      { status: "progress", file: "config.json", loaded: 50, total: 100 },
      { status: "done", file: "config.json" },
      { status: "initiate", file: "model.onnx" },
      { status: "progress", file: "model.onnx", loaded: 25, total: 100 },
      { status: "done", file: "model.onnx" },
    ];
    const pipeline = vi.fn(async (_audio: Float32Array, options: Record<string, unknown>) => {
      expect(options).toEqual({
        task: "transcribe",
        chunk_length_s: 30,
        stride_length_s: 5,
        return_timestamps: false,
        language: "hi",
      });
      return { text: "नमस्ते" };
    });
    const createPipeline: CreateSttPipeline = vi.fn(async ({ onProgress }) => {
      for (const event of progress) onProgress(event);
      return pipeline;
    });
    const core = new SttWorkerCore(createPipeline);
    const { messages, emit } = collect();

    await core.handle(
      {
        type: "load",
        id: 1,
        repository: "onnx-community/whisper-base",
        host: "https://huggingface.co/",
        device: "webgpu",
      },
      emit,
    );
    const progressMessages = messages.filter((message) => message.type === "progress");
    expect(progressMessages.length).toBeGreaterThan(0);
    const lastProgress = progressMessages[progressMessages.length - 1];
    expect(lastProgress).toMatchObject({
      type: "progress",
      id: 1,
      loadedBytes: 200,
      totalBytes: 200,
      percent: 100,
    });
    expect(messages[messages.length - 1]).toEqual({
      type: "loaded",
      id: 1,
      device: "webgpu",
    });
    expect(createPipeline).toHaveBeenCalledTimes(1);

    const audio = Float32Array.from([0, 0.1, 0.2]);
    await core.handle({ type: "transcribe", id: 2, audio, language: "hi" }, emit);
    expect(pipeline).toHaveBeenCalledTimes(1);
    expect(pipeline.mock.calls[0]?.[0]).toBe(audio);
    expect(messages[messages.length - 1]).toEqual({ type: "result", id: 2, text: "नमस्ते" });
  });

  it("reuses an already loaded model and omits language for auto and moonshine", async () => {
    const calls: Array<{ audio: Float32Array; options: Record<string, unknown> }> = [];
    const pipeline: SttPipeline = async (audio, options) => {
      calls.push({ audio, options: options as Record<string, unknown> });
      return { text: "ok" };
    };
    const createPipeline = vi.fn(async () => pipeline);
    const core = new SttWorkerCore(createPipeline);
    const { messages, emit } = collect();
    const load = {
      type: "load" as const,
      id: 1,
      repository: "onnx-community/whisper-tiny",
      host: "https://huggingface.co/",
      device: "wasm" as const,
    };
    await core.handle(load, emit);
    await core.handle({ ...load, id: 2 }, emit);
    expect(createPipeline).toHaveBeenCalledTimes(1);
    expect(messages.filter((message) => message.type === "loaded")).toHaveLength(2);

    await core.handle(
      { type: "transcribe", id: 3, audio: new Float32Array(4), language: null },
      emit,
    );
    expect(calls[0]?.options).toEqual({
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: false,
    });

    await core.handle(
      {
        type: "load",
        id: 4,
        repository: "onnx-community/moonshine-tiny-ONNX",
        host: "https://huggingface.co/",
        device: "wasm",
      },
      emit,
    );
    await core.handle(
      { type: "transcribe", id: 5, audio: new Float32Array(4), language: "hi" },
      emit,
    );
    const lastCall = calls[calls.length - 1]?.options;
    expect(lastCall?.language).toBeUndefined();
  });

  it("falls back from WebGPU to WASM when loading fails", async () => {
    const devices: string[] = [];
    const createPipeline: CreateSttPipeline = async ({ device }) => {
      devices.push(device);
      if (device === "webgpu") throw new Error("no available backend for webgpu");
      return basePipeline;
    };
    const core = new SttWorkerCore(createPipeline);
    const { messages, emit } = collect();
    await core.handle(
      {
        type: "load",
        id: 1,
        repository: "onnx-community/whisper-tiny",
        host: "https://huggingface.co/",
        device: "webgpu",
      },
      emit,
    );
    expect(devices).toEqual(["webgpu", "wasm"]);
    expect(messages[messages.length - 1]).toEqual({ type: "loaded", id: 1, device: "wasm" });
  });

  it("retries a failed WebGPU transcription on WASM", async () => {
    const core = new SttWorkerCore(async ({ device }) => {
      if (device === "webgpu") {
        return async () => {
          throw new Error("webgpu kernel failed");
        };
      }
      return async () => ({ text: "recovered" });
    });
    const { messages, emit } = collect();
    await core.handle(
      {
        type: "load",
        id: 1,
        repository: "onnx-community/whisper-tiny",
        host: "https://huggingface.co/",
        device: "webgpu",
      },
      emit,
    );
    await core.handle({ type: "transcribe", id: 2, audio: new Float32Array(4), language: null }, emit);
    expect(messages).toContainEqual({ type: "loaded", id: 2, device: "wasm" });
    expect(messages[messages.length - 1]).toEqual({ type: "result", id: 2, text: "recovered" });
  });

  it("emits plain errors for missing models and failed loads", async () => {
    const core = new SttWorkerCore(async () => {
      throw new Error("Out of memory: allocation failed");
    });
    const { messages, emit } = collect();
    await core.handle({ type: "transcribe", id: 1, audio: new Float32Array(4), language: null }, emit);
    expect(messages[0]).toMatchObject({ type: "error", id: 1, code: "not-loaded" });
    await core.handle(
      {
        type: "load",
        id: 2,
        repository: "onnx-community/whisper-base",
        host: "https://huggingface.co/",
        device: "wasm",
      },
      emit,
    );
    expect(messages[messages.length - 1]).toMatchObject({
      type: "error",
      id: 2,
      code: "out-of-memory",
    });
  });

  it("disposes pipelines and emits disposed", async () => {
    const dispose = vi.fn(async () => undefined);
    const pipeline = Object.assign(async () => ({ text: "" }), { dispose });
    const core = new SttWorkerCore(async () => pipeline);
    const { messages, emit } = collect();
    await core.handle(
      {
        type: "load",
        id: 1,
        repository: "onnx-community/whisper-base",
        host: "https://huggingface.co/",
        device: "wasm",
      },
      emit,
    );
    await core.handle({ type: "dispose", id: 2 }, emit);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(messages[messages.length - 1]).toEqual({ type: "disposed", id: 2 });
  });

  it("classifies worker errors into plain messages", () => {
    expect(classifySttError(new Error("Array buffer allocation failed")).code).toBe("out-of-memory");
    expect(classifySttError(new Error("Could not locate file: 404")).code).toBe(
      "model-download-failed",
    );
    expect(classifySttError(new Error("Unsupported device")).code).toBe("model-load-failed");
    expect(classifySttError(new Error("boom")).message).toContain("couldn't be loaded");
  });
});
