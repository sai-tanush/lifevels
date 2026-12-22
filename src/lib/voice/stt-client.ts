"use client";

import { getVoiceCapabilities, type VoiceCapabilities } from "./capabilities";
import { VoiceInputError, voiceErrorMessage } from "./errors";
import type {
  SttDevice,
  SttErrorMessage,
  SttInboundMessage,
  SttLoadedMessage,
  SttOutboundMessage,
  SttProgressMessage,
  SttResultMessage,
} from "./protocol";

export { getVoiceCapabilities };
export type { VoiceCapabilities };

export type SttProgress = {
  file: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
};

type PendingRequest = {
  kind: "load" | "transcribe" | "dispose";
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  onProgress?: (progress: SttProgress) => void;
};

export type SttLoadOptions = {
  repository: string;
  host: string;
  device?: SttDevice;
  onProgress?: (progress: SttProgress) => void;
};

export type SttLoadResult = { device: SttDevice };

export type SttTranscribeOptions = {
  language?: string | null;
};

export type SttDriver = {
  postMessage: (message: SttInboundMessage, transfer?: Transferable[]) => void;
  terminate: () => void;
  addEventListener: (type: string, listener: (event: MessageEvent | ErrorEvent) => void) => void;
};

function createDefaultWorker(): SttDriver {
  const worker = new Worker(new URL("./stt-worker.ts", import.meta.url), { type: "module" });
  return {
    postMessage: (message, transfer) => worker.postMessage(message, transfer ?? []),
    terminate: () => worker.terminate(),
    addEventListener: (type, listener) => {
      worker.addEventListener(type, listener as EventListener);
    },
  };
}

/**
 * Promise API around the speech Web Worker. The worker is created lazily and
 * receives audio as a transferable Float32Array; nothing is uploaded anywhere.
 */
export class SttClient {
  private worker: SttDriver | null = null;
  private nextId = 1;
  private pending = new Map<number, PendingRequest>();
  private loadedKey: string | null = null;
  private loadedDevice: SttDevice | null = null;
  private loadPromise: { key: string; promise: Promise<SttLoadResult> } | null = null;

  constructor(private readonly createWorker: () => SttDriver = createDefaultWorker) {}

  private ensureWorker(): SttDriver {
    if (this.worker) return this.worker;
    if (typeof Worker === "undefined") {
      throw new VoiceInputError("unsupported", voiceErrorMessage("unsupported"));
    }
    const worker = this.createWorker();
    worker.addEventListener("message", (event) => {
      this.handleMessage((event as MessageEvent).data as SttOutboundMessage);
    });
    worker.addEventListener("error", (event) => {
      const message =
        typeof (event as ErrorEvent).message === "string" && (event as ErrorEvent).message
          ? (event as ErrorEvent).message
          : "The voice worker stopped unexpectedly.";
      this.failAll(new VoiceInputError("model-load-failed", message));
    });
    this.worker = worker;
    return worker;
  }

  private handleMessage(message: SttOutboundMessage) {
    if (!message || typeof message !== "object") return;
    const pending = this.pending.get(message.id);
    if (!pending) return;
    if (message.type === "progress") {
      const progress = message as SttProgressMessage;
      pending.onProgress?.({
        file: progress.file,
        loadedBytes: progress.loadedBytes,
        totalBytes: progress.totalBytes,
        percent: progress.percent,
      });
      return;
    }
    if (message.type === "loaded") {
      const loaded = message as SttLoadedMessage;
      this.pending.delete(message.id);
      pending.resolve({ device: loaded.device });
      return;
    }
    if (message.type === "result") {
      const result = message as SttResultMessage;
      this.pending.delete(message.id);
      pending.resolve(result.text);
      return;
    }
    if (message.type === "error") {
      const error = message as SttErrorMessage;
      this.pending.delete(message.id);
      pending.reject(new VoiceInputError(mapErrorCode(error.code), error.message));
      return;
    }
    if (message.type === "disposed") {
      this.pending.delete(message.id);
      pending.resolve(undefined);
    }
  }

  private failAll(error: Error) {
    for (const [, request] of this.pending) request.reject(error);
    this.pending.clear();
    this.loadPromise = null;
    this.loadedKey = null;
    this.loadedDevice = null;
    this.worker = null;
  }

  private send<T>(
    message: SttInboundMessage,
    kind: PendingRequest["kind"],
    onProgress?: (progress: SttProgress) => void,
    transfer?: Transferable[],
  ): Promise<T> {
    const worker = this.ensureWorker();
    return new Promise<T>((resolve, reject) => {
      this.pending.set(message.id, {
        kind,
        resolve: resolve as (value: unknown) => void,
        reject,
        onProgress,
      });
      try {
        worker.postMessage(message, transfer);
      } catch (error) {
        this.pending.delete(message.id);
        reject(
          error instanceof Error
            ? error
            : new VoiceInputError("model-load-failed", voiceErrorMessage("model-load-failed")),
        );
      }
    });
  }

  async load(options: SttLoadOptions): Promise<SttLoadResult> {
    const key = `${options.host}|${options.repository}`;
    if (this.loadedKey === key && this.loadedDevice) return { device: this.loadedDevice };
    if (this.loadPromise && this.loadPromise.key === key) return this.loadPromise.promise;
    const device: SttDevice = options.device ?? (getVoiceCapabilities().webgpu ? "webgpu" : "wasm");
    const id = this.nextId++;
    const promise = this.send<SttLoadResult>(
      {
        type: "load",
        id,
        repository: options.repository,
        host: options.host,
        device,
      },
      "load",
      options.onProgress,
    ).then((result) => {
      this.loadedKey = key;
      this.loadedDevice = result.device;
      this.loadPromise = null;
      return result;
    });
    promise.catch(() => {
      if (this.loadPromise?.promise === promise) this.loadPromise = null;
    });
    this.loadPromise = { key, promise };
    return promise;
  }

  async transcribe(audio: Float32Array, options: SttTranscribeOptions = {}): Promise<string> {
    if (!this.loadedKey) {
      throw new VoiceInputError("model-load-failed", "Load the voice model first.");
    }
    const id = this.nextId++;
    const copy = audio.slice();
    return this.send<string>(
      { type: "transcribe", id, audio: copy, language: options.language ?? null },
      "transcribe",
      undefined,
      [copy.buffer],
    );
  }

  async dispose(): Promise<void> {
    const worker = this.worker;
    if (!worker) return;
    for (const [, request] of this.pending) {
      request.reject(new VoiceInputError("cancelled", ""));
    }
    this.pending.clear();
    this.loadedKey = null;
    this.loadedDevice = null;
    this.loadPromise = null;
    this.worker = null;
    try {
      worker.terminate();
    } catch {
      // already gone
    }
  }
}

function mapErrorCode(code: string): VoiceInputError["code"] {
  switch (code) {
    case "out-of-memory":
      return "out-of-memory";
    case "model-download-failed":
      return "model-download-failed";
    case "model-load-failed":
      return "model-load-failed";
    case "transcription-failed":
      return "transcription-failed";
    case "not-loaded":
      return "model-load-failed";
    default:
      return "model-load-failed";
  }
}
