/** Messages exchanged with the on-device speech Web Worker. */

export type SttDevice = "webgpu" | "wasm";

export type SttTranscribeOptions = {
  language?: string;
  task?: string;
  chunk_length_s?: number;
  stride_length_s?: number;
  return_timestamps?: boolean;
};

export type SttLoadMessage = {
  type: "load";
  id: number;
  repository: string;
  host: string;
  device: SttDevice;
};

export type SttTranscribeMessage = {
  type: "transcribe";
  id: number;
  audio: Float32Array;
  language: string | null;
};

export type SttDisposeMessage = {
  type: "dispose";
  id: number;
};

export type SttInboundMessage = SttLoadMessage | SttTranscribeMessage | SttDisposeMessage;

export type SttProgressMessage = {
  type: "progress";
  id: number;
  file: string;
  loadedBytes: number;
  totalBytes: number;
  percent: number;
};

export type SttLoadedMessage = {
  type: "loaded";
  id: number;
  device: SttDevice;
};

export type SttResultMessage = {
  type: "result";
  id: number;
  text: string;
};

export type SttErrorMessage = {
  type: "error";
  id: number;
  message: string;
  code: string;
};

export type SttDisposedMessage = {
  type: "disposed";
  id: number;
};

export type SttOutboundMessage =
  | SttProgressMessage
  | SttLoadedMessage
  | SttResultMessage
  | SttErrorMessage
  | SttDisposedMessage;

export type SttRawProgress = {
  status?: string;
  name?: string;
  file?: string;
  loaded?: number;
  total?: number;
  progress?: number;
};
