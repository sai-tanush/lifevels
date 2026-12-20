"use client";

import * as React from "react";
import {
  SystemNotificationHost,
  type NotificationTone,
} from "./system-notification";
import { readSoundPreference, writeSoundPreference } from "./sound";

export type NotifyInput = {
  title?: string;
  message: string;
  tone?: NotificationTone;
  playSound?: boolean;
  autoDismissMs?: number;
};

type SystemContextValue = {
  notify: (input: NotifyInput) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
};

const SystemContext = React.createContext<SystemContextValue>({
  notify: () => undefined,
  soundEnabled: true,
  toggleSound: () => undefined,
});

export function useHunterSystem(): SystemContextValue {
  return React.useContext(SystemContext);
}

type QueuedNotification = NotifyInput & { id: number };

export function SystemProvider({ children }: { children: React.ReactNode }) {
  const [soundEnabled, setSoundEnabled] = React.useState(true);
  const [queue, setQueue] = React.useState<QueuedNotification[]>([]);
  const idRef = React.useRef(1);

  React.useEffect(() => {
    setSoundEnabled(readSoundPreference());
  }, []);

  const notify = React.useCallback((input: NotifyInput) => {
    const id = idRef.current;
    idRef.current += 1;
    setQueue((current) => [...current, { ...input, id }]);
  }, []);

  const toggleSound = React.useCallback(() => {
    setSoundEnabled((current) => {
      const next = !current;
      writeSoundPreference(next);
      return next;
    });
  }, []);

  const dismissCurrent = React.useCallback(() => {
    setQueue((current) => current.slice(1));
  }, []);

  const value = React.useMemo(
    () => ({ notify, soundEnabled, toggleSound }),
    [notify, soundEnabled, toggleSound],
  );

  return (
    <SystemContext.Provider value={value}>
      {children}
      <SystemNotificationHost
        notifications={queue}
        soundEnabled={soundEnabled}
        onDismiss={dismissCurrent}
      />
    </SystemContext.Provider>
  );
}

/**
 * Triggers notifications once on mount (e.g. "Daily Quest has arrived").
 * With `onceKey`, the trigger fires only once per browser session for that key.
 */
export function NotificationTrigger({
  items,
  onceKey,
}: {
  items: NotifyInput[];
  onceKey?: string;
}) {
  const { notify } = useHunterSystem();
  const firedRef = React.useRef(false);
  const itemsRef = React.useRef(items);
  itemsRef.current = items;

  React.useEffect(() => {
    if (firedRef.current) return;
    firedRef.current = true;
    if (onceKey) {
      try {
        if (window.sessionStorage.getItem(`hunter-seen:${onceKey}`) === "1") return;
        window.sessionStorage.setItem(`hunter-seen:${onceKey}`, "1");
      } catch {
        // sessionStorage may be unavailable; still notify.
      }
    }
    for (const item of itemsRef.current) notify(item);
  }, [notify, onceKey]);

  return null;
}
