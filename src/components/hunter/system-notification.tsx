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
  info: "System",
  success: "Notice",
  warn: "Warning",
  danger: "Penalty",
};

export function SystemNotification({
  title,
  message,
  tone = "info",
  soundEnabled = true,
  playSound = true,
  speed = 30,
  autoDismissMs = 4000,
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
    }, 160);
    return () => {
      window.clearTimeout(startTimer);
      if (interval !== null) window.clearInterval(interval);
    };
  }, [message, reduceMotion, speed]);

  React.useEffect(() => {
    if (typed >= message.length && !doneTyping) setDoneTyping(true);
  }, [typed, message.length, doneTyping]);

  React.useEffect(() => {
    if (autoDismissMs <= 0) return;
    const timer = window.setTimeout(dismiss, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [autoDismissMs, dismiss, message, title]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dismiss]);

  const shown = message.slice(0, typed);
  const showCursor = !doneTyping;
  const heading = title ?? SIGNAL_LABEL[tone];

  return (
    <motion.button
      type="button"
      onClick={dismiss}
      drag="y"
      dragConstraints={{ top: -28, bottom: 0 }}
      dragElastic={0.3}
      onDragEnd={(_, info) => {
        if (info.offset.y < -14) dismiss();
      }}
      aria-live="polite"
      aria-label={`${heading}: ${message}. Tap or swipe to dismiss.`}
      className="hp-panel sys-toast pointer-events-auto relative block w-full cursor-pointer"
      style={{ ["--hp-accent" as string]: style.accent }}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.97 }}
      transition={{ duration: reduceMotion ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] }}
    >
      <span
        className="sys-toast-glyph"
        style={{
          color: style.badgeText,
          backgroundColor: style.accent,
        }}
        aria-hidden="true"
      >
        !
      </span>
      <span className="min-w-0 flex-1">
        <span className="sys-toast-title" style={{ color: style.accent }}>
          {heading}
        </span>
        <span className="sys-toast-msg">
          {shown}
          {showCursor ? (
            <span
              className="ml-0.5 inline-block h-[1em] w-[6px] translate-y-[2px] align-baseline"
              style={{ backgroundColor: style.accent }}
              aria-hidden="true"
            />
          ) : null}
        </span>
      </span>
    </motion.button>
  );
}

/**
 * Host that slides notifications in below the Hunter header, compact and
 * top-centered with an 8px margin so the header and bottom nav stay clear.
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
    <div className="pointer-events-none fixed top-[calc(4rem+8px)] right-0 left-0 z-[80] flex justify-center px-2">
      <div className="w-full max-w-[460px] md:max-w-[480px]">
        <AnimatePresence mode="wait" initial={false}>
          {current ? (
            <SystemNotification
              key={current.id}
              title={current.title}
              message={current.message}
              tone={current.tone}
              soundEnabled={soundEnabled}
              playSound={current.playSound}
              autoDismissMs={current.autoDismissMs ?? 4000}
              onDismiss={onDismiss}
            />
          ) : null}
        </AnimatePresence>
      </div>
    </div>
  );
}
