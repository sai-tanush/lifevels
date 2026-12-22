/// <reference lib="webworker" />

import { env, LogLevel, pipeline } from "@huggingface/transformers";
import { resolveVoiceHost } from "./env";
import type { SttInboundMessage, SttOutboundMessage, SttRawProgress } from "./protocol";
import { SttWorkerCore } from "./worker-core";

const core = new SttWorkerCore(async ({ repository, host, device, onProgress }) => {
  env.remoteHost = resolveVoiceHost(host, self.location.origin);
  env.allowLocalModels = false;
  env.allowRemoteModels = true;
  env.useBrowserCache = true;
  env.logLevel = LogLevel.ERROR;
  const wasm = env.backends.onnx.wasm;
  if (wasm) {
    wasm.wasmPaths = "/vendor/ort/";
    wasm.numThreads = 1;
    wasm.proxy = false;
  }
  const transcriber = await pipeline("automatic-speech-recognition", repository, {
    device,
    dtype: "q8",
    progress_callback: (progress: unknown) => {
      onProgress(progress as SttRawProgress);
    },
  });
  return async (audio, options) => {
    const output = await transcriber(audio, options);
    if (Array.isArray(output)) {
      return { text: typeof output[0]?.text === "string" ? output[0].text : "" };
    }
    return { text: typeof output?.text === "string" ? output.text : "" };
  };
});

const scope = self as unknown as {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage: (message: SttOutboundMessage) => void;
};

scope.onmessage = (event: MessageEvent) => {
  const message = event.data as SttInboundMessage;
  void core.handle(message, (out) => scope.postMessage(out));
};
