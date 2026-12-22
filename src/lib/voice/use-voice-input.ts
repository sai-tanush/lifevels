"use client";

import * as React from "react";
import {
  getVoiceCapabilities,
  isOnDeviceVoiceSupported,
  type VoiceCapabilities,
} from "./capabilities";
import { countCachedModelFiles } from "./cache";
import { MIN_RECORDING_SAMPLES } from "./dsp";
import { getVoiceModelEnv, resolveVoiceModelRepository } from "./env";
import { toVoiceError, voiceErrorMessage } from "./errors";
import { VOICE_SLOW_TRANSCRIBE_MS, type VoiceEngine, type VoiceLanguage, type VoiceModelId } from "./models";
import { VoiceRecorder } from "./recorder";
import {
  INITIAL_VOICE_STATE,
  isVoiceActive,
  voiceReducer,
  type VoiceErrorStage,
  type VoiceState,
} from "./state";
import { SttClient } from "./stt-client";
import { browserSpeechLanguage, whisperLanguage } from "./text";
import { useSpeechRecognition } from "@/components/agent/use-speech-recognition";

export type UseVoiceInputOptions = {
  engine: VoiceEngine;
  model: VoiceModelId;
  language: VoiceLanguage;
  browserLanguageOverride: string;
  onTranscript: (finalText: string, interimText: string) => void;
  onEnd: (finalText: string) => void;
};

export type UseVoiceInputResult = {
  capabilities: VoiceCapabilities;
  available: boolean;
  state: VoiceState;
  level: number;
  active: boolean;
  press: () => void;
  cancel: () => void;
  acceptConsent: () => void;
  declineConsent: () => void;
  retryLoad: () => void;
  startBrowser: () => void;
  browserSupported: boolean;
};

const EMPTY_CAPABILITIES: VoiceCapabilities = {
  worker: false,
  audioContext: false,
  mediaDevices: false,
  secureContext: false,
  webgpu: false,
  speechRecognition: false,
  cache: false,
  saveData: false,
};

export function useVoiceInput(options: UseVoiceInputOptions): UseVoiceInputResult {
  const { engine } = options;
  const [state, dispatch] = React.useReducer(voiceReducer, INITIAL_VOICE_STATE);
  const [level, setLevel] = React.useState(0);
  const [capabilities, setCapabilities] = React.useState<VoiceCapabilities>(EMPTY_CAPABILITIES);
  const [browserError, setBrowserError] = React.useState<string | null>(null);

  const stateRef = React.useRef(state);
  stateRef.current = state;
  const optionsRef = React.useRef(options);
  optionsRef.current = options;
  const sessionRef = React.useRef(0);
  const clientRef = React.useRef<SttClient | null>(null);
  const recorderRef = React.useRef<VoiceRecorder | null>(null);
  const slowTimerRef = React.useRef<number | null>(null);
  const browserFinalRef = React.useRef("");
  const browserIgnoreEndRef = React.useRef(false);

  React.useEffect(() => {
    setCapabilities(getVoiceCapabilities());
  }, [engine]);

  React.useEffect(() => {
    return () => {
      clearSlowTimer();
      sessionRef.current += 1;
      recorderRef.current?.cancel();
      recorderRef.current = null;
      const client = clientRef.current;
      clientRef.current = null;
      if (client) void client.dispose();
    };
  }, []);

  function clearSlowTimer() {
    if (slowTimerRef.current !== null) {
      window.clearTimeout(slowTimerRef.current);
      slowTimerRef.current = null;
    }
  }

  function startSlowTimer(token: number) {
    clearSlowTimer();
    slowTimerRef.current = window.setTimeout(() => {
      slowTimerRef.current = null;
      if (token === sessionRef.current) dispatch({ type: "SLOW" });
    }, VOICE_SLOW_TRANSCRIBE_MS);
  }

  function fail(stage: VoiceErrorStage, code: keyof typeof VOICE_ERROR_MESSAGES, token?: number) {
    if (typeof token === "number" && token !== sessionRef.current) return;
    clearSlowTimer();
    setLevel(0);
    dispatch({
      type: "ERROR",
      message: VOICE_ERROR_MESSAGES[code],
      stage,
      code,
    });
  }

  const speech = useSpeechRecognition({
    onTranscript: (finalText, interimText) => {
      browserFinalRef.current = finalText;
      setBrowserError(null);
      optionsRef.current.onTranscript(finalText, interimText);
    },
    onError: (message) => {
      if (browserIgnoreEndRef.current) return;
      setBrowserError(message || null);
    },
    onEnd: () => {
      const ignored = browserIgnoreEndRef.current;
      browserIgnoreEndRef.current = false;
      if (ignored) return;
      const finalText = browserFinalRef.current;
      browserFinalRef.current = "";
      optionsRef.current.onEnd(finalText);
    },
  });

  async function handleRecordingResult(
    result: { audio: Float32Array; reason: string },
    token: number,
    client: SttClient,
  ) {
    if (token !== sessionRef.current) return;
    if (result.reason === "cancelled") return;
    if (result.reason === "no-speech" || result.audio.length < MIN_RECORDING_SAMPLES) {
      fail("record", "no-speech", token);
      return;
    }
    dispatch({ type: "TRANSCRIBING" });
    startSlowTimer(token);
    try {
      const transcript = await client.transcribe(result.audio, {
        language: whisperLanguage(optionsRef.current.language),
      });
      if (token !== sessionRef.current) return;
      clearSlowTimer();
      const text = transcript.trim();
      if (!text) {
        fail("record", "no-speech", token);
        return;
      }
      optionsRef.current.onTranscript(text, "");
      dispatch({ type: "DONE" });
      optionsRef.current.onEnd(text);
    } catch (error) {
      if (token !== sessionRef.current) return;
      clearSlowTimer();
      const voiceError = toVoiceError(error);
      if (voiceError.code === "cancelled") return;
      dispatch({
        type: "ERROR",
        message: voiceError.message,
        stage: "transcribe",
        code: voiceError.code,
      });
    }
  }

  async function startRecorder(token: number, client: SttClient) {
    const recorder = new VoiceRecorder();
    recorderRef.current = recorder;
    dispatch({ type: "REQUEST_PERMISSION" });
    const stopped = recorder.whenStopped().then((result) => {
      if (recorderRef.current === recorder) recorderRef.current = null;
      setLevel(0);
      return handleRecordingResult(result, token, client);
    });
    try {
      await recorder.start({
        onLevel: (value) => {
          if (token === sessionRef.current) setLevel(value);
        },
        onAutoStop: () => {
          if (token === sessionRef.current) {
            dispatch({ type: "TRANSCRIBING" });
            startSlowTimer(token);
          }
        },
      });
      if (token !== sessionRef.current) {
        recorder.cancel();
        return;
      }
      dispatch({ type: "LISTENING" });
    } catch (error) {
      const voiceError = toVoiceError(error);
      if (token !== sessionRef.current || voiceError.code === "cancelled") return;
      const stage: VoiceErrorStage =
        voiceError.code === "permission-denied" || voiceError.code === "no-microphone" || voiceError.code === "microphone-busy"
          ? "permission"
          : "record";
      dispatch({
        type: "ERROR",
        message: voiceError.message,
        stage,
        code: voiceError.code,
      });
    }
    void stopped;
  }

  async function loadAndListen(token: number, repository: string, host: string) {
    let client = clientRef.current;
    if (!client) {
      client = new SttClient();
      clientRef.current = client;
    }
    try {
      const result = await client.load({
        repository,
        host,
        onProgress: (progress) => {
          if (token !== sessionRef.current) return;
          dispatch({
            type: "PROGRESS",
            progress: {
              percent: progress.percent,
              loadedBytes: progress.loadedBytes,
              totalBytes: progress.totalBytes,
              file: progress.file,
            },
          });
        },
      });
      if (token !== sessionRef.current) return;
      dispatch({ type: "LOADED", device: result.device });
      await startRecorder(token, client);
    } catch (error) {
      if (token !== sessionRef.current) return;
      const voiceError = toVoiceError(error);
      if (voiceError.code === "cancelled") return;
      if (clientRef.current === client) {
        clientRef.current = null;
        void client.dispose();
      }
      dispatch({
        type: "ERROR",
        message: voiceError.message,
        stage: "load",
        code: voiceError.code,
      });
    }
  }

  async function beginOnDevice(token: number) {
    const caps = getVoiceCapabilities();
    setCapabilities(caps);
    if (!isOnDeviceVoiceSupported(caps)) {
      fail("capability", "unsupported", token);
      return;
    }
    if (!caps.secureContext) {
      fail("capability", "insecure-context", token);
      return;
    }
    if (!caps.mediaDevices) {
      fail("capability", "no-microphone", token);
      return;
    }
    const env = getVoiceModelEnv();
    const repository = resolveVoiceModelRepository(optionsRef.current.model, env);
    const cachedFiles = await countCachedModelFiles(repository, env.host);
    if (token !== sessionRef.current) return;
    if (cachedFiles < 7) {
      dispatch({ type: "NEEDS_CONSENT", partialFiles: cachedFiles });
      return;
    }
    dispatch({ type: "LOAD_START" });
    void loadAndListen(token, repository, env.host);
  }

  function press() {
    const current = optionsRef.current;
    if (current.engine === "off") return;
    if (current.engine === "browser") {
      setBrowserError(null);
      if (speech.listening) {
        speech.stop();
        return;
      }
      browserFinalRef.current = "";
      browserIgnoreEndRef.current = false;
      speech.start(browserSpeechLanguage(current.language, current.browserLanguageOverride));
      return;
    }
    const phase = stateRef.current.phase;
    if (phase === "listening") {
      recorderRef.current?.stop();
      return;
    }
    if (phase === "consent") return;
    if (phase === "loading" || phase === "requesting" || phase === "transcribing") {
      cancel();
      return;
    }
    const token = ++sessionRef.current;
    setLevel(0);
    setBrowserError(null);
    void beginOnDevice(token);
  }

  function cancel() {
    const phase = stateRef.current.phase;
    sessionRef.current += 1;
    clearSlowTimer();
    setLevel(0);
    if (optionsRef.current.engine === "browser") {
      if (speech.listening) {
        browserIgnoreEndRef.current = true;
        speech.stop();
      }
      setBrowserError(null);
      return;
    }
    const recorder = recorderRef.current;
    recorderRef.current = null;
    recorder?.cancel();
    if (phase === "loading" || phase === "consent") {
      const client = clientRef.current;
      clientRef.current = null;
      if (client) void client.dispose();
    }
    dispatch({ type: "CANCEL" });
  }

  function acceptConsent() {
    if (stateRef.current.phase !== "consent") return;
    const env = getVoiceModelEnv();
    const repository = resolveVoiceModelRepository(optionsRef.current.model, env);
    const token = sessionRef.current;
    dispatch({ type: "ACCEPT_CONSENT" });
    void loadAndListen(token, repository, env.host);
  }

  function declineConsent() {
    if (stateRef.current.phase !== "consent") return;
    cancel();
  }

  function retryLoad() {
    if (stateRef.current.phase !== "error") return;
    const env = getVoiceModelEnv();
    const repository = resolveVoiceModelRepository(optionsRef.current.model, env);
    const token = ++sessionRef.current;
    dispatch({ type: "RETRY_LOAD" });
    void loadAndListen(token, repository, env.host);
  }

  function startBrowser() {
    setBrowserError(null);
    browserFinalRef.current = "";
    browserIgnoreEndRef.current = false;
    speech.start(
      browserSpeechLanguage(optionsRef.current.language, optionsRef.current.browserLanguageOverride),
    );
  }

  const browserSupported = speech.supported || capabilities.speechRecognition;
  const available =
    engine === "on-device"
      ? isOnDeviceVoiceSupported(capabilities)
      : engine === "browser"
        ? browserSupported
        : false;

  const effectiveState: VoiceState =
    engine === "browser"
      ? {
          ...INITIAL_VOICE_STATE,
          phase: browserError ? "error" : speech.listening ? "listening" : "idle",
          errorMessage: browserError,
          errorStage: browserError ? "permission" : null,
          errorCode: null,
        }
      : state;

  return {
    capabilities,
    available,
    state: effectiveState,
    level,
    active: engine === "browser" ? speech.listening || Boolean(browserError) : isVoiceActive(state),
    press,
    cancel,
    acceptConsent,
    declineConsent,
    retryLoad,
    startBrowser,
    browserSupported,
  };
}

const VOICE_ERROR_MESSAGES = {
  unsupported: voiceErrorMessage("unsupported"),
  "insecure-context": voiceErrorMessage("insecure-context"),
  "no-microphone": voiceErrorMessage("no-microphone"),
  "no-speech": voiceErrorMessage("no-speech"),
} as const;
