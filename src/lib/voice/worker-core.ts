/**
 * Worker protocol core with an injectable pipeline factory so it can be unit
 * tested without ONNX Runtime or a real Web Worker.
 */

import type {
  SttDevice,
  SttErrorMessage,
  SttInboundMessage,
  SttOutboundMessage,
  SttRawProgress,
  SttTranscribeOptions,
} from "./protocol";

export type SttPipeline = (
  audio: Float32Array,
  options: SttTranscribeOptions,
) => Promise<{ text: string }>;

export type CreateSttPipelineArgs = {
  repository: string;
  host: string;
  device: SttDevice;
  onProgress: (progress: SttRawProgress) => void;
};

export type CreateSttPipeline = (args: CreateSttPipelineArgs) => Promise<SttPipeline>;

export type EmitSttMessage = (message: SttOutboundMessage) => void;

type LoadedState = {
  repository: string;
  host: string;
  device: SttDevice;
  pipeline: SttPipeline;
};

export type SttErrorInfo = { code: string; message: string };

export function classifySttError(error: unknown): SttErrorInfo {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? "");
  if (/out of memory|\boom\b|allocation|array buffer|allocation failed|not enough memory/i.test(raw)) {
    return {
      code: "out-of-memory",
      message:
        "There isn't enough memory to run this voice model. Try a smaller model in Settings → Agent.",
    };
  }
  if (/could not locate file|404|failed to fetch|network|load failed|fetch/i.test(raw)) {
    return {
      code: "model-download-failed",
      message: "The voice model couldn't be downloaded. Check your connection and try again.",
    };
  }
  if (/unsupported|no available backend|webgpu|device/i.test(raw)) {
    return {
      code: "model-load-failed",
      message: "The voice model couldn't be loaded on this device. Try again or choose a smaller model.",
    };
  }
  return {
    code: "model-load-failed",
    message: "The voice model couldn't be loaded. Try again.",
  };
}

function classifyTranscribeError(error: unknown): SttErrorInfo {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? "");
  if (/out of memory|\boom\b|allocation|array buffer/i.test(raw)) return classifySttError(error);
  return { code: "transcription-failed", message: "Voice transcription failed. Try again." };
}

export class SttWorkerCore {
  private loaded: LoadedState | null = null;
  private progressFiles = new Map<string, { loaded: number; total: number }>();
  private progressEmitted = -1;

  constructor(private readonly createPipeline: CreateSttPipeline) {}

  async handle(message: SttInboundMessage, emit: EmitSttMessage): Promise<void> {
    if (message.type === "load") {
      await this.handleLoad(message.id, message.repository, message.host, message.device, emit);
      return;
    }
    if (message.type === "transcribe") {
      await this.handleTranscribe(message.id, message.audio, message.language, emit);
      return;
    }
    await this.disposePipeline();
    emit({ type: "disposed", id: message.id });
  }

  private resetProgress() {
    this.progressFiles.clear();
    this.progressEmitted = -1;
  }

  private trackProgress(id: number, progress: SttRawProgress, emit: EmitSttMessage) {
    const file = progress.file || progress.name || "model";
    const entry = this.progressFiles.get(file) ?? { loaded: 0, total: 0 };
    const status = progress.status ?? "";
    if (status === "initiate") {
      this.progressFiles.set(file, entry);
    } else if (status === "progress" || status === "download") {
      const total = typeof progress.total === "number" && progress.total > 0 ? progress.total : entry.total;
      const loaded =
        typeof progress.loaded === "number"
          ? progress.loaded
          : typeof progress.progress === "number" && total > 0
            ? (progress.progress / 100) * total
            : entry.loaded;
      this.progressFiles.set(file, { loaded, total });
    } else if (status === "done" || status === "ready") {
      const total = entry.total > 0 ? entry.total : entry.loaded;
      this.progressFiles.set(file, { loaded: total, total });
    } else {
      return;
    }
    let loadedSum = 0;
    let totalSum = 0;
    for (const item of this.progressFiles.values()) {
      loadedSum += Math.min(item.loaded, item.total > 0 ? item.total : item.loaded);
      totalSum += item.total;
    }
    const fallbackPercent = typeof progress.progress === "number" ? progress.progress : 0;
    const percent =
      totalSum > 0 ? Math.max(0, Math.min(100, (loadedSum / totalSum) * 100)) : Math.max(0, Math.min(100, fallbackPercent));
    if (
      status === "done" ||
      status === "ready" ||
      this.progressEmitted < 0 ||
      percent >= this.progressEmitted + 0.5 ||
      percent >= 100
    ) {
      this.progressEmitted = percent;
      emit({
        type: "progress",
        id,
        file,
        loadedBytes: loadedSum,
        totalBytes: totalSum,
        percent,
      });
    }
  }

  private async tryLoad(
    repository: string,
    host: string,
    device: SttDevice,
    id: number,
    emit: EmitSttMessage,
  ): Promise<SttPipeline> {
    this.resetProgress();
    return this.createPipeline({
      repository,
      host,
      device,
      onProgress: (progress) => this.trackProgress(id, progress, emit),
    });
  }

  private async handleLoad(
    id: number,
    repository: string,
    host: string,
    device: SttDevice,
    emit: EmitSttMessage,
  ): Promise<void> {
    if (
      this.loaded &&
      this.loaded.repository === repository &&
      this.loaded.host === host &&
      (this.loaded.device === device || device === "wasm")
    ) {
      emit({ type: "loaded", id, device: this.loaded.device });
      return;
    }
    await this.disposePipeline();
    try {
      let actualDevice: SttDevice = device;
      let pipeline: SttPipeline;
      try {
        pipeline = await this.tryLoad(repository, host, device, id, emit);
      } catch (error) {
        if (device !== "webgpu") throw error;
        actualDevice = "wasm";
        pipeline = await this.tryLoad(repository, host, "wasm", id, emit);
      }
      this.loaded = { repository, host, device: actualDevice, pipeline };
      emit({ type: "loaded", id, device: actualDevice });
    } catch (error) {
      const info = classifySttError(error);
      const message: SttErrorMessage = {
        type: "error",
        id,
        message: info.message,
        code: info.code,
      };
      emit(message);
    }
  }

  private async handleTranscribe(
    id: number,
    audio: Float32Array,
    language: string | null,
    emit: EmitSttMessage,
  ): Promise<void> {
    const loaded = this.loaded;
    if (!loaded) {
      emit({
        type: "error",
        id,
        message: "Load the voice model first.",
        code: "not-loaded",
      });
      return;
    }
    const englishOnly = loaded.repository.toLowerCase().includes("moonshine");
    const options: SttTranscribeOptions = {
      task: "transcribe",
      chunk_length_s: 30,
      stride_length_s: 5,
      return_timestamps: false,
    };
    if (language && !englishOnly) options.language = language;
    try {
      const result = await loaded.pipeline(audio, options);
      emit({ type: "result", id, text: typeof result?.text === "string" ? result.text : "" });
    } catch (error) {
      if (loaded.device === "webgpu") {
        try {
          await this.disposePipeline();
          const fallback = await this.tryLoad(loaded.repository, loaded.host, "wasm", id, emit);
          this.loaded = {
            repository: loaded.repository,
            host: loaded.host,
            device: "wasm",
            pipeline: fallback,
          };
          emit({ type: "loaded", id, device: "wasm" });
          const result = await fallback(audio, options);
          emit({ type: "result", id, text: typeof result?.text === "string" ? result.text : "" });
          return;
        } catch {
          // Fall through to the plain failure message.
        }
      }
      const info = classifyTranscribeError(error);
      emit({ type: "error", id, message: info.message, code: info.code });
    }
  }

  private async disposePipeline(): Promise<void> {
    const pipeline = this.loaded?.pipeline as (SttPipeline & { dispose?: () => Promise<void> | void }) | undefined;
    this.loaded = null;
    try {
      await pipeline?.dispose?.();
    } catch {
      // Disposal is best effort.
    }
  }

  async dispose(emit?: EmitSttMessage, id?: number): Promise<void> {
    await this.disposePipeline();
    if (emit && typeof id === "number") emit({ type: "disposed", id });
  }
}
