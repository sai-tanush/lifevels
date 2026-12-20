"use client";

import * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { playCue, type SoundCue } from "./sound";

export type NotificationTone = "info" | "success" | "warn" | "danger";

const TONE_STYLES: Record<NotificationTone, { accent: string; badgeText: string; label: string }> =
  {
    info: { accent: "#3FA9FF", badgeText: "#05070F", label: "System" },
    success: { accent: "#4ADE80", badgeText: "#05070F", label: "System" },
    warn: { accent: "#F5C451", badgeText: "#05070F", label: "Warning" },
    danger: { accent: "#FF4D5E", badgeText: "#05070F", label: "Penalty" },
  };

export type SystemNotificationProps = {
  title?: string;
  message: string;
  lines?: string[];
  tone?: NotificationTone;
  cue?: SoundCue;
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
  lines,
  tone = "info",
  cue,
  soundEnabled = true,
  playSound = true,
  speed = 30,
  autoDismissMs = 4000,
  onDismiss,
}: SystemNotificationProps) {
  const reduceMotion = useReducedMotion();
  const style = TONE_STYLES[tone];
  const hasLines = Array.isArray(lines) && lines.length > 0;
  const lineKey = hasLines ? lines.join("\u0001") : "";
  const introRef = React.useRef<string[]>(lines ?? []);
  introRef.current = lines ?? [];

  const [phase, setPhase] = React.useState<"intro" | "toast">(hasLines ? "intro" : "toast");
  const [introLine, setIntroLine] = React.useState(0);
  const [introChars, setIntroChars] = React.useState(0);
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
    setIntroLine(0);
    setIntroChars(0);
    setPhase(hasLines ? "intro" : "toast");
  }, [message, title, lineKey, hasLines]);

  React.useEffect(() => {
    if (!soundEnabled || !playSound) return;
    playCue(cue ?? (tone === "danger" ? "penalty" : "notification"));
  }, [cue, soundEnabled, playSound, tone]);

  React.useEffect(() => {
    if (phase !== "intro" || !hasLines) return;
    const intro = introRef.current;
    if (intro.length === 0) {
      setPhase("toast");
      return;
    }
    const timers: number[] = [];
    const intervals: number[] = [];
    let cancelled = false;

    if (reduceMotion) {
      setIntroLine(intro.length);
      setIntroChars(0);
      timers.push(window.setTimeout(() => setPhase("toast"), 2000));
      return () => {
        cancelled = true;
        timers.forEach((timer) => window.clearTimeout(timer));
      };
    }

    const intervalMs = Math.max(16, Math.round(1000 / Math.max(1, speed)));
    const typeLine = (index: number) => {
      if (cancelled) return;
      if (index >= intro.length) {
        timers.push(window.setTimeout(() => setPhase("toast"), 950));
        return;
      }
      setIntroLine(index);
      setIntroChars(0);
      let count = 0;
      const interval = window.setInterval(() => {
        count = Math.min(intro[index]!.length, count + 1);
        setIntroChars(count);
        if (count >= intro[index]!.length) {
          window.clearInterval(interval);
          if (cancelled) return;
          if (index + 1 < intro.length) {
            timers.push(window.setTimeout(() => typeLine(index + 1), 420));
          } else {
            timers.push(window.setTimeout(() => setPhase("toast"), 950));
          }
        }
      }, intervalMs);
      intervals.push(interval);
    };
    timers.push(window.setTimeout(() => typeLine(0), 160));

    return () => {
      cancelled = true;
      timers.forEach((timer) => window.clearTimeout(timer));
      intervals.forEach((interval) => window.clearInterval(interval));
    };
  }, [phase, hasLines, lineKey, reduceMotion, speed]);

  React.useEffect(() => {
    if (phase !== "toast") return;
    if (reduceMotion || hasLines) {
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
  }, [phase, hasLines, message, reduceMotion, speed]);

  React.useEffect(() => {
    if (phase !== "toast") return;
    if (typed >= message.length && !doneTyping) setDoneTyping(true);
  }, [phase, typed, message.length, doneTyping]);

  React.useEffect(() => {
    if (phase !== "toast") return;
    if (autoDismissMs <= 0) return;
    const timer = window.setTimeout(dismiss, autoDismissMs);
    return () => window.clearTimeout(timer);
  }, [autoDismissMs, dismiss, phase, message, title]);

  const isIntro = phase === "intro" && hasLines;
  const skipOrDismiss = React.useCallback(() => {
    if (phase === "intro") {
      setPhase("toast");
      return;
    }
    dismiss();
  }, [phase, dismiss]);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") skipOrDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [skipOrDismiss]);

  const shown = message.slice(0, typed);
  const showCursor = !doneTyping;
  const heading = title ?? SIGNAL_LABEL[tone];
  const intro = introRef.current;

  return (
    <motion.button
      type="button"
      layout
      onClick={skipOrDismiss}
      drag={isIntro ? false : "y"}
      dragConstraints={isIntro ? undefined : { top: -28, bottom: 0 }}
      dragElastic={0.3}
      onDragEnd={(_, info) => {
        if (!isIntro && info.offset.y < -14) dismiss();
      }}
      className={`hp-panel sys-toast pointer-events-auto relative block w-full cursor-pointer${isIntro ? " sys-welcome" : ""}`}
      style={{ ["--hp-accent" as string]: style.accent }}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -18, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -14, scale: 0.97 }}
      transition={{
        duration: reduceMotion ? 0.12 : 0.22,
        ease: [0.22, 1, 0.36, 1],
        layout: { duration: reduceMotion ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] },
      }}
    >
      {isIntro ? (
        <>
          <span className="sys-welcome-head">
            <span
              className="sys-toast-glyph"
              style={{ color: style.badgeText, backgroundColor: style.accent }}
              aria-hidden="true"
            >
              !
            </span>
            <span className="min-w-0 flex-1">
              <span className="sys-toast-title" style={{ color: style.accent }}>
                System
              </span>
              <span className="sys-welcome-sub">Hunter System · Daily Sync</span>
            </span>
            <span className="sys-welcome-skip" aria-hidden="true">
              Tap to skip
            </span>
          </span>
          <span className="sys-welcome-lines">
            {intro.map((line, index) => {
              const text =
                reduceMotion || index < introLine
                  ? line
                  : index === introLine
                    ? line.slice(0, introChars)
                    : "";
              const typing = !reduceMotion && index === introLine && introChars < line.length;
              return (
                <span
                  key={index}
                  className="sys-welcome-line"
                  data-current={index === introLine ? "true" : undefined}
                >
                  {text}
                  {typing ? (
                    <span
                      className="sys-welcome-cursor"
                      style={{ backgroundColor: style.accent }}
                      aria-hidden="true"
                    />
                  ) : null}
                </span>
              );
            })}
          </span>
        </>
      ) : (
        <>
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
        </>
      )}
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
    lines?: string[];
    tone?: NotificationTone;
    cue?: SoundCue;
    playSound?: boolean;
    autoDismissMs?: number;
  }>;
  soundEnabled: boolean;
  onDismiss: () => void;
}) {
  const current = notifications[0];
  const announcement = current
    ? current.lines && current.lines.length > 0
      ? `${current.title ?? "System"}. ${current.lines.join(" ")} Tap to skip.`
      : `${current.title ?? "System"}: ${current.message}`
    : "";
  return (
    <div className="pointer-events-none fixed top-[calc(4rem+8px+env(safe-area-inset-top))] right-0 left-0 z-[80] flex justify-center px-2">
      <div className="sr-only" role="status" aria-live="polite">
        {announcement}
      </div>
      <div className="w-full max-w-[460px] md:max-w-[480px]">
        <AnimatePresence mode="wait" initial={false}>
          {current ? (
            <SystemNotification
              key={current.id}
              title={current.title}
              message={current.message}
              lines={current.lines}
              tone={current.tone}
              cue={current.cue}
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
