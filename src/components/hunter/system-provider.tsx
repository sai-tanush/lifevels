"use client";

import * as React from "react";
import { SystemNotificationHost, type NotificationTone } from "./system-notification";
import {
  HAPTIC_PATTERNS,
  readHapticsPreference,
  readSoundPreference,
  setSoundEnabled as setAudioEnabled,
  unlockAudio,
  writeHapticsPreference,
  writeSoundPreference,
  type HapticEvent,
  type SoundCue,
} from "./sound";
import { claimOnceKey, questNoticeKey } from "./notices";

export type NotifyInput = {
  title?: string;
  message: string;
  lines?: string[];
  tone?: NotificationTone;
  cue?: SoundCue;
  playSound?: boolean;
  autoDismissMs?: number;
};

type SystemContextValue = {
  notify: (input: NotifyInput) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
  hapticsEnabled: boolean;
  toggleHaptics: () => void;
  vibrate: (pattern?: number | number[]) => void;
  haptic: (event: HapticEvent) => void;
};

const SystemContext = React.createContext<SystemContextValue>({
  notify: () => undefined,
  soundEnabled: true,
  toggleSound: () => undefined,
  hapticsEnabled: true,
  toggleHaptics: () => undefined,
  vibrate: () => undefined,
  haptic: () => undefined,
});

export function useHunterSystem(): SystemContextValue {
  return React.useContext(SystemContext);
}

type QueuedNotification = NotifyInput & { id: number };

export function SystemProvider({ children }: { children: React.ReactNode }) {
  const [soundEnabled, setSoundEnabled] = React.useState(true);
  const [hapticsEnabled, setHapticsEnabled] = React.useState(true);
  const [queue, setQueue] = React.useState<QueuedNotification[]>([]);
  const idRef = React.useRef(1);

  React.useEffect(() => {
    const stored = readSoundPreference();
    setSoundEnabled(stored);
    setAudioEnabled(stored);
    setHapticsEnabled(readHapticsPreference());
  }, []);

  React.useEffect(() => {
    const unlock = () => unlockAudio();
    window.addEventListener("pointerdown", unlock, { once: true, passive: true });
    window.addEventListener("keydown", unlock, { once: true });
    window.addEventListener("touchstart", unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      window.removeEventListener("touchstart", unlock);
    };
  }, []);

  const notify = React.useCallback((input: NotifyInput) => {
    const id = idRef.current;
    idRef.current += 1;
    setQueue((current) => [...current, { ...input, id }]);
  }, []);

  const toggleSound = React.useCallback(() => {
    unlockAudio();
    setSoundEnabled((current) => {
      const next = !current;
      writeSoundPreference(next);
      setAudioEnabled(next);
      return next;
    });
  }, []);

  const toggleHaptics = React.useCallback(() => {
    setHapticsEnabled((current) => {
      const next = !current;
      writeHapticsPreference(next);
      return next;
    });
  }, []);

  const vibrate = React.useCallback(
    (pattern: number | number[] = 30) => {
      if (!hapticsEnabled) return;
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(pattern);
        }
      } catch {
        // Vibration unsupported or blocked: ignore.
      }
    },
    [hapticsEnabled],
  );

  const haptic = React.useCallback(
    (event: HapticEvent) => {
      if (!hapticsEnabled) return;
      try {
        if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
          navigator.vibrate(HAPTIC_PATTERNS[event]);
        }
      } catch {
        // Vibration unsupported or blocked: ignore.
      }
    },
    [hapticsEnabled],
  );

  const dismissCurrent = React.useCallback(() => {
    setQueue((current) => current.slice(1));
  }, []);

  const value = React.useMemo(
    () => ({ notify, soundEnabled, toggleSound, hapticsEnabled, toggleHaptics, vibrate, haptic }),
    [notify, soundEnabled, toggleSound, hapticsEnabled, toggleHaptics, vibrate, haptic],
  );

  return (
    <SystemContext.Provider value={value}>
      <SystemNotificationHost
        notifications={queue}
        soundEnabled={soundEnabled}
        onDismiss={dismissCurrent}
      />
      {children}
    </SystemContext.Provider>
  );
}

/**
 * First open of the day: greets the player with a two-line System window intro
 * that types in sequence, then collapses into the normal toast. Claims the active
 * quest notice key so the status page does not repeat the same line.
 */
export function DailyWelcome({
  today,
  name = "Hunter",
  silent = false,
}: {
  today: string;
  name?: string;
  silent?: boolean;
}) {
  const { notify } = useHunterSystem();
  const firedRef = React.useRef(false);

  React.useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    if (!claimOnceKey(`daily-welcome:${today}`)) return;
    claimOnceKey(questNoticeKey(today, "active"));
    if (silent) return;
    notify({
      title: "System",
      message: "[Daily Quest has arrived.]",
      lines: [`[Welcome back, ${name.trim() || "Hunter"}.]`, "[Daily Quest has arrived.]"],
      tone: "info",
      autoDismissMs: 4000,
    });
  }, [name, notify, silent, today]);

  return null;
}

/**
 * Triggers notifications once on mount (e.g. "Daily Quest has arrived").
 * With `onceKey`, the trigger fires only once per day/state: the dismissed key is
 * persisted in localStorage, so page navigation does not replay the notice.
 */
export function NotificationTrigger({
  items,
  onceKey,
}: {
  items: NotifyInput[];
  onceKey?: string;
}) {
  const { notify } = useHunterSystem();
  const itemsRef = React.useRef(items);
  itemsRef.current = items;
  const firedOnceRef = React.useRef(false);
  const firedForKeyRef = React.useRef<string | null>(null);
  const hasItems = items.length > 0;

  React.useEffect(() => {
    if (!hasItems) return;
    if (onceKey) {
      if (firedForKeyRef.current === onceKey) return;
      firedForKeyRef.current = onceKey;
      if (!claimOnceKey(onceKey)) return;
    } else {
      if (firedOnceRef.current) return;
      firedOnceRef.current = true;
    }
    const queued = itemsRef.current;
    if (queued.length === 0) return;
    for (const item of queued) notify(item);
  }, [hasItems, notify, onceKey]);

  return null;
}
