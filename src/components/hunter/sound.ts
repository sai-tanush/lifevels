const STORAGE_KEY = "hunter-system-sound";
const HAPTICS_KEY = "hunter-system-haptics";

export type SoundCue = "notification" | "objective" | "clear" | "levelup" | "penalty";
export type HapticEvent = "tap" | "objective" | "clear" | "levelup" | "penalty";

export const MASTER_VOLUME = 0.12;

export const HAPTIC_PATTERNS: Record<HapticEvent, number | number[]> = {
  tap: 12,
  objective: 20,
  clear: [30, 40, 30],
  levelup: [50, 30, 80],
  penalty: [60, 50, 60],
};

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

let soundEnabled = true;
let unlocked = false;
let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;

export function setSoundEnabled(enabled: boolean): void {
  soundEnabled = enabled;
}

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (audioCtx) return audioCtx;
  try {
    const AudioContextCtor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextCtor) return null;
    audioCtx = new AudioContextCtor();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = MASTER_VOLUME;
    masterGain.connect(audioCtx.destination);
  } catch {
    audioCtx = null;
    masterGain = null;
  }
  return audioCtx;
}

/** Must be called from a user gesture before any cue can play. */
export function unlockAudio(): void {
  if (typeof window === "undefined") return;
  unlocked = true;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === "suspended") {
    void ctx.resume().catch(() => undefined);
  }
}

type NoteOptions = {
  freq: number;
  type?: OscillatorType;
  start: number;
  duration: number;
  peak?: number;
  attack?: number;
  endFreq?: number;
  endTime?: number;
};

function playNote(ctx: AudioContext, out: AudioNode, options: NoteOptions): void {
  const {
    freq,
    type = "sine",
    start,
    duration,
    peak = 0.45,
    attack = 0.012,
    endFreq,
    endTime,
  } = options;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(
      Math.max(1, endFreq),
      start + (endTime ?? duration * 0.5),
    );
  }
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + Math.max(0.004, attack));
  gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(gain);
  gain.connect(out);
  osc.start(start);
  osc.stop(start + duration + 0.02);
}

function playCueNow(ctx: AudioContext, out: AudioNode, cue: SoundCue): void {
  const now = ctx.currentTime + 0.01;
  if (cue === "notification") {
    playNote(ctx, out, { freq: 880, start: now, duration: 0.3, peak: 0.5, type: "sine" });
    playNote(ctx, out, { freq: 1174.66, start: now + 0.085, duration: 0.36, peak: 0.42 });
    return;
  }
  if (cue === "objective") {
    playNote(ctx, out, {
      freq: 1318.5,
      endFreq: 1760,
      start: now,
      duration: 0.07,
      peak: 0.55,
      attack: 0.004,
      type: "triangle",
    });
    playNote(ctx, out, {
      freq: 2637,
      start: now,
      duration: 0.035,
      peak: 0.18,
      attack: 0.002,
      type: "sine",
    });
    return;
  }
  if (cue === "clear") {
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      playNote(ctx, out, {
        freq,
        start: now + index * 0.075,
        duration: 0.24,
        peak: 0.42,
        type: "triangle",
      });
    });
    return;
  }
  if (cue === "levelup") {
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(600, now);
    filter.frequency.exponentialRampToValueAtTime(4200, now + 0.45);
    filter.Q.value = 0.8;
    filter.connect(out);
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, index) => {
      playNote(ctx, filter, {
        freq,
        start: now + index * 0.04,
        duration: 0.95,
        peak: 0.28,
        attack: 0.07,
        type: "sawtooth",
      });
    });
    playNote(ctx, out, {
      freq: 1567.98,
      start: now + 0.28,
      duration: 0.7,
      peak: 0.22,
      attack: 0.03,
      type: "sine",
    });
    return;
  }
  // penalty: low, muted double pulse
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.value = 320;
  filter.connect(out);
  [0, 0.22].forEach((offset, index) => {
    playNote(ctx, filter, {
      freq: index === 0 ? 110 : 92.5,
      type: "sawtooth",
      start: now + offset,
      duration: 0.18,
      peak: 0.6,
      attack: 0.015,
    });
    playNote(ctx, filter, {
      freq: index === 0 ? 55 : 46.25,
      type: "sine",
      start: now + offset,
      duration: 0.2,
      peak: 0.55,
      attack: 0.015,
    });
  });
}

/** Plays a short synthesized cue. Fails silently when muted or before a user gesture. */
export function playCue(cue: SoundCue): void {
  if (typeof window === "undefined") return;
  if (!soundEnabled || !unlocked) return;
  try {
    const ctx = audioCtx ?? getAudioContext();
    if (!ctx || !masterGain) return;
    if (ctx.state === "suspended") void ctx.resume().catch(() => undefined);
    playCueNow(ctx, masterGain, cue);
  } catch {
    // Autoplay policies or missing audio hardware: ignore.
  }
}
