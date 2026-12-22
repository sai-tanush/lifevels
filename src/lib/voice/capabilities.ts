/** Feature detection for voice engines. Safe on the server. */

export type VoiceCapabilities = {
  worker: boolean;
  audioContext: boolean;
  mediaDevices: boolean;
  secureContext: boolean;
  webgpu: boolean;
  speechRecognition: boolean;
  cache: boolean;
  saveData: boolean;
};

type ConnectionLike = { saveData?: boolean; effectiveType?: string };

export function getVoiceCapabilities(): VoiceCapabilities {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      worker: false,
      audioContext: false,
      mediaDevices: false,
      secureContext: false,
      webgpu: false,
      speechRecognition: false,
      cache: false,
      saveData: false,
    };
  }
  const nav = navigator as Navigator & { connection?: ConnectionLike; gpu?: unknown };
  const speech = window as unknown as {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return {
    worker: typeof Worker !== "undefined",
    audioContext:
      typeof window.AudioContext !== "undefined" ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !== "undefined",
    mediaDevices: typeof navigator.mediaDevices?.getUserMedia === "function",
    secureContext: window.isSecureContext === true,
    webgpu: Boolean(nav.gpu),
    speechRecognition: Boolean(speech.SpeechRecognition ?? speech.webkitSpeechRecognition),
    cache: typeof caches !== "undefined",
    saveData: nav.connection?.saveData === true,
  };
}

export function isOnDeviceVoiceSupported(capabilities: VoiceCapabilities = getVoiceCapabilities()): boolean {
  return capabilities.worker && capabilities.audioContext;
}

export function isBrowserVoiceSupported(capabilities: VoiceCapabilities = getVoiceCapabilities()): boolean {
  return capabilities.speechRecognition;
}
