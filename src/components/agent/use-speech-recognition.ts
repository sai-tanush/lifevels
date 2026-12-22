"use client";

import * as React from "react";

type SpeechAlternative = { transcript: string };
type SpeechResult = { isFinal: boolean; length: number; [index: number]: SpeechAlternative };
type SpeechResultList = { length: number; [index: number]: SpeechResult };
type SpeechEvent = { resultIndex: number; results: SpeechResultList };
type SpeechErrorEvent = { error?: string };
type SpeechRecognitionLike = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
};
type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const scope = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition ?? null;
}

export type SpeechSessionCallbacks = {
  onTranscript: (finalText: string, interimText: string) => void;
  onError: (message: string) => void;
  onEnd: () => void;
};

export function speechErrorMessage(code: string | undefined, secure: boolean): string {
  if (!secure) return "Voice input needs a secure (https) connection.";
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access is blocked. Allow it in your browser settings and try again.";
    case "audio-capture":
      return "No microphone was found.";
    case "network":
      return "Speech recognition needs an internet connection.";
    case "no-speech":
      return "I didn't hear anything. Tap the mic and try again.";
    case "aborted":
      return "";
    default:
      return "Voice input stopped. Try again.";
  }
}

export function useSpeechRecognition(callbacks: SpeechSessionCallbacks) {
  const [supported, setSupported] = React.useState(false);
  const [listening, setListening] = React.useState(false);
  const recognitionRef = React.useRef<SpeechRecognitionLike | null>(null);
  const silenceTimerRef = React.useRef<number | null>(null);
  const callbacksRef = React.useRef(callbacks);
  callbacksRef.current = callbacks;

  React.useEffect(() => {
    setSupported(getSpeechRecognitionCtor() !== null);
    return () => {
      if (silenceTimerRef.current) window.clearTimeout(silenceTimerRef.current);
      try {
        recognitionRef.current?.abort();
      } catch {
        // already stopped
      }
    };
  }, []);

  const clearSilenceTimer = React.useCallback(() => {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }, []);

  const stop = React.useCallback(() => {
    clearSilenceTimer();
    const recognition = recognitionRef.current;
    recognitionRef.current = null;
    if (recognition) {
      try {
        recognition.stop();
      } catch {
        // already stopped
      }
    }
    setListening(false);
  }, [clearSilenceTimer]);

  const start = React.useCallback(
    (language?: string) => {
      const Ctor = getSpeechRecognitionCtor();
      if (!Ctor) {
        callbacksRef.current.onError("Voice input isn't available in this browser.");
        return;
      }
      if (typeof window !== "undefined" && !window.isSecureContext) {
        callbacksRef.current.onError("Voice input needs a secure (https) connection.");
        return;
      }
      if (recognitionRef.current) {
        stop();
        return;
      }
      let recognition: SpeechRecognitionLike;
      try {
        recognition = new Ctor();
      } catch {
        callbacksRef.current.onError("Voice input isn't available in this browser.");
        return;
      }
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.lang =
        (language && language.trim()) ||
        (typeof navigator !== "undefined" && navigator.language) ||
        "en-IN";
      recognition.onresult = (event) => {
        let finalText = "";
        let interimText = "";
        for (let index = 0; index < event.results.length; index += 1) {
          const result = event.results[index];
          const text = result?.[0]?.transcript ?? "";
          if (result?.isFinal) finalText += text;
          else interimText += text;
        }
        callbacksRef.current.onTranscript(finalText, interimText);
        clearSilenceTimer();
        silenceTimerRef.current = window.setTimeout(() => {
          if (recognitionRef.current === recognition) {
            try {
              recognition.stop();
            } catch {
              // already stopped
            }
          }
        }, 2500);
      };
      recognition.onerror = (event) => {
        if (event.error === "aborted") return;
        const message = speechErrorMessage(
          event.error,
          typeof window === "undefined" || window.isSecureContext,
        );
        if (message) callbacksRef.current.onError(message);
      };
      recognition.onend = () => {
        clearSilenceTimer();
        if (recognitionRef.current === recognition) recognitionRef.current = null;
        setListening(false);
        callbacksRef.current.onEnd();
      };
      try {
        recognition.start();
      } catch {
        callbacksRef.current.onError("Voice input couldn't start. Try again.");
        return;
      }
      recognitionRef.current = recognition;
      setListening(true);
      callbacksRef.current.onError("");
    },
    [clearSilenceTimer, stop],
  );

  return { supported, listening, start, stop };
}
