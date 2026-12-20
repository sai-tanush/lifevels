"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { playDing } from "./sound";

export type NotificationTone = "info" | "success" | "warn" | "danger";

const TONE_STYLES: Record<
  NotificationTone,
  { accent: string; badgeText: string; label: string }
> = {
  info: { accent: "#3FA9FF", badgeText: "#05070F", label: "System" },
  success: { accent: "#4ADE80", badgeText: "#05070F", label: "System" },
  warn: { accent: "#F5C451", badgeText: "#05070F", label: "Warning" },
  danger: { accent: "#FF4D5E", badgeText: "#05070F", label: "Penalty" },
};

export type SystemNotificationProps = {
  title?: string;
  message: string;
  tone?: NotificationTone;
  soundEnabled?: boolean;
  playSound?: boolean;
  /** Characters per second for the typing effect. */
  speed?: number;
  /** Time to wait after typing finishes before auto-dismissing. */
  autoDismissMs?: number;
  onDismiss?: () => void;
};

const SIGNAL_LABEL: Record<NotificationTone, string> = {
  info: "SYSTEM",
  success: "NOTICE",
  warn: "ALERT",
  danger: "PENALTY",
};

export function SystemNotification({
  title,
  message,
  tone = "info",
  soundEnabled = true,
  playSound = true,
  speed = 30,
  autoDismissMs = 4200,
  onDismiss,
}: SystemNotificationProps) {
  const reduceMotion = useReducedMotion();
  const style = TONE_STYLES[tone];
  const [typed, setTyped] = React.useState(0);
  const [doneTyping, setDoneTyping] = React.useState(false);
  const dismissedRef = React.useRef(false);
  const onDismissRef = React.useRef(onDismiss);
  onDismissRef.current = onDismiss;

  const dismiss = React.useCallback(() => {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    onDismissRef.current?.();
  }, []);

  React.useEffect(() => {
    dismissedRef.current = false;
    setTyped(0);
    setDoneTyping(false);
  }, [message, title]);

  React.useEffect(() => {
    if (soundEnabled && playSound) playDing(tone);
  }, [soundEnabled, playSound, tone]);

  React.useEffect(() => {
    if (reduceMotion) {
      setTyped(message.length);
      setDoneTyping(true);
      return;
    }
    setTyped(0);
    setDoneTyping(false);
    const intervalMs = Math.max(16, Math.round(1000 / Math.max(1, speed)));
    let interval: number | null = null;
    const startTimer = window.setTimeout(() => {
      interval = window.setInterval(() => {
        setTyped((current) => {
          if (current >= message.length) {
            if (interval !== null) window.clearInterval(interval);
            return current;
          }
          const next = Math.min(message.length, current + 1);
          if (next >= message.length) {
            if (interval !== null) window.clearInterval(interval);
          }
          return next;
        });
      }, intervalMs);
    }, 180);
    return () => {
      window.clearTimeout(startTimer);
      if (interval !== null) window.clearInterval(interval);
    };
  }, [message, reduceMotion, speed]);

  React.useEffect(() => {
    if (typed >= message.length && !doneTyping) setDoneTyping(true);
  }, [typed, message.length, doneTyping]);

  React.useEffect(() => {
    if (!doneTyping) return;
    if (autoDismissMs <= 0) return;
    const timer = window.setTimeout(dismiss, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [doneTyping, autoDismissMs, dismiss]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dismiss]);

  const shown = message.slice(0, typed);
  const showCursor = !doneTyping;

  return (
    <motion.button
      type="button"
      onClick={dismiss}
      aria-live="polite"
      aria-label={`${title ?? SIGNAL_LABEL[tone]}: ${message}. Tap to dismiss.`}
      className="hp-panel pointer-events-auto relative block w-full cursor-pointer text-left"
      style={{ ["--hp-accent" as string]: style.accent }}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -10 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.24, ease: [0.22, 1, 0.36, 1] }}
    >
      <div className="flex items-start gap-3">
        <span
          className="hunter-mono flex h-6 w-6 shrink-0 items-center justify-center text-[14px] font-bold leading-none"
          style={{
            color: style.badgeText,
            backgroundColor: style.accent,
            boxShadow: `0 0 12px ${style.accent}88`,
          }}
          aria-hidden="true"
        >
          !
        </span>
        <div className="min-w-0 flex-1">
          <p
            className="hunter-mono text-[10.5px] uppercase tracking-[0.16em]"
            style={{ color: style.accent }}
          >
            {title ?? SIGNAL_LABEL[tone]}
          </p>
          <p className="hunter-mono mt-1 text-[12.5px] leading-relaxed break-words text-[#DCEBFF]">
            {shown}
            {showCursor ? (
              <span
                className="ml-0.5 inline-block h-[1em] w-[7px] translate-y-[2px] align-baseline"
                style={{ backgroundColor: style.accent }}
                aria-hidden="true"
              />
            ) : null}
          </p>
          {doneTyping ? (
            <p className="hunter-mono mt-2 text-[9.5px] uppercase tracking-[0.14em] text-[#8FA9CC]/70">
              Tap to dismiss
            </p>
          ) : null}
        </div>
      </div>
    </motion.button>
  );
}

/**
 * Host that slides notifications in below the Hunter header, one at a time:
 * top-right on desktop (max 420px) and full width minus 16px gutters on mobile,
 * so the top navigation/rank badge and bottom nav stay uncovered.
 */
export function SystemNotificationHost({
  notifications,
  soundEnabled,
  onDismiss,
}: {
  notifications: Array<{
    id: number;
    title?: string;
    message: string;
    tone?: NotificationTone;
    playSound?: boolean;
    autoDismissMs?: number;
  }>;
  soundEnabled: boolean;
  onDismiss: () => void;
}) {
  const current = notifications[0];
  return (
    <div className="pointer-events-none fixed top-[calc(4rem+12px)] right-2 left-2 z-[80] flex justify-end md:right-6 md:left-auto">
      <div className="w-full md:w-[420px] md:max-w-[calc(100vw-32px)]">
        <AnimatePresence mode="wait" initial={false}>
          {current ? (
            <SystemNotification
              key={current.id}
              title={current.title}
              message={current.message}
              tone={current.tone}
              soundEnabled={soundEnabled}
              playSound={current.playSound}
              autoDismissMs={current.autoDismissMs}
              onDismiss={onDismiss}
            />
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
