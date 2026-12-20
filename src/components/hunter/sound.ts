const STORAGE_KEY = "hunter-system-sound";
const HAPTICS_KEY = "hunter-system-haptics";

export function readSoundPreference(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw !== "off";
  } catch {
    return true;
  }
}

export function writeSoundPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off");
  } catch {
    // Storage may be unavailable in private mode.
  }
}

export function readHapticsPreference(): boolean {
  try {
    const raw = window.localStorage.getItem(HAPTICS_KEY);
    return raw !== "off";
  } catch {
    return true;
  }
}

export function writeHapticsPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(HAPTICS_KEY, enabled ? "on" : "off");
  } catch {
    // Storage may be unavailable in private mode.
  }
}

type Tone = "info" | "success" | "warn" | "danger";

/** Soft two-note synth "ding" for System notifications. Fails silently when audio is blocked. */
export function playDing(tone: Tone = "info"): void {
  if (typeof window === "undefined") return;
  try {
    const AudioContextCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return;
    const ctx = new AudioContextCtor();
    const now = ctx.currentTime;
    const notes =
      tone === "danger"
        ? [330, 247]
        : tone === "warn"
          ? [660, 880]
          : tone === "success"
            ? [784, 1175]
            : [880, 1175];

    notes.forEach((freq, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now + index * 0.075);
      const start = now + index * 0.075;
      const end = start + 0.32;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.055, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(end + 0.02);
    });

    window.setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 900);
  } catch {
    // Autoplay policies or missing audio hardware: ignore.
  }
}
