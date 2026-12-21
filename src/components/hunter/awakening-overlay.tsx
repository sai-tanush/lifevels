"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowRight, Check } from "lucide-react";
import { renameHunterAction } from "@/app/(hunter)/gym/actions";
import { useHunterSystem } from "./system-provider";
import { SystemPanel } from "./system-panel";

const AWAKENED_KEY = "hunter-awakened:v1";

const INTRO_LINES = [
  "[System link established.]",
  "[You are registered as a Player.]",
  "[Your first Daily Quest is waiting.]",
];

function wasAwakened(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(AWAKENED_KEY) === "1";
  } catch {
    return false;
  }
}

function markAwakened(): void {
  try {
    window.localStorage.setItem(AWAKENED_KEY, "1");
  } catch {
    // Storage unavailable; the overlay simply stays per session.
  }
}

export function AwakeningOverlay({
  isNewPlayer,
  initialName,
  today,
}: {
  isNewPlayer: boolean;
  initialName: string;
  today: string;
}) {
  const router = useRouter();
  const { notify, haptic } = useHunterSystem();
  const reduceMotion = useReducedMotion();
  const [open, setOpen] = React.useState(false);
  const [phase, setPhase] = React.useState<"intro" | "name" | "ready">("intro");
  const [lineIndex, setLineIndex] = React.useState(0);
  const [charCount, setCharCount] = React.useState(0);
  const [name, setName] = React.useState("");
  const [savedName, setSavedName] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const introDone = lineIndex >= INTRO_LINES.length;

  React.useEffect(() => {
    if (!isNewPlayer || wasAwakened()) return;
    setOpen(true);
  }, [isNewPlayer]);

  React.useEffect(() => {
    if (!open || phase !== "intro" || reduceMotion) return;
    if (lineIndex >= INTRO_LINES.length) return;
    const line = INTRO_LINES[lineIndex] ?? "";
    if (charCount >= line.length) {
      const pause = window.setTimeout(() => {
        setLineIndex((current) => current + 1);
        setCharCount(0);
      }, 420);
      return () => window.clearTimeout(pause);
    }
    const timer = window.setTimeout(() => setCharCount((current) => current + 1), 33);
    return () => window.clearTimeout(timer);
  }, [open, phase, lineIndex, charCount, reduceMotion]);

  React.useEffect(() => {
    if (!open || phase !== "name") return;
    const timer = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => window.clearTimeout(timer);
  }, [open, phase]);

  const finish = React.useCallback(
    (skipped: boolean, displayName?: string) => {
      markAwakened();
      setOpen(false);
      haptic(skipped ? "tap" : "objective");
      if (skipped) {
        notify({
          title: "System",
          message: "[Daily Quest has arrived.]",
          lines: ["[Awakening paused.]", "[Daily Quest has arrived.]"],
          tone: "info",
          autoDismissMs: 4000,
        });
      } else {
        notify({
          title: "Daily Quest",
          message: "[Daily Quest has arrived.]",
          tone: "info",
          autoDismissMs: 4200,
        });
        if (displayName) router.refresh();
      }
    },
    [haptic, notify, router],
  );

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        finish(true);
        return;
      }
      if (event.key === "Enter" && phase === "intro" && (introDone || reduceMotion)) {
        event.preventDefault();
        setPhase("name");
      }
      if (event.key === "Enter" && phase === "ready") {
        event.preventDefault();
        finish(false, savedName);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, phase, introDone, reduceMotion, finish, savedName]);

  const handleNameSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Enter a name to continue.");
      return;
    }
    setPending(true);
    setError(null);
    void renameHunterAction({ name: trimmed })
      .then((result) => {
        if (!result.ok) {
          setError(result.error ?? "Could not register the name.");
          return;
        }
        setSavedName(trimmed);
        setPhase("ready");
        haptic("clear");
      })
      .catch(() => setError("Could not register the name."))
      .finally(() => setPending(false));
  };

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          key="awakening"
          className="fixed inset-0 z-[95] flex items-center justify-center overflow-y-auto bg-[#05070F]/95 px-3 py-6 hunter-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Hunter System awakening"
          data-today={today}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reduceMotion ? 0.12 : 0.24 }}
        >
          <div
            className="pointer-events-none absolute inset-0"
            aria-hidden="true"
            style={{
              background:
                "radial-gradient(ellipse 62% 48% at 50% 44%, rgba(11,21,48,0.96), transparent 72%), radial-gradient(ellipse 42% 34% at 50% 50%, rgba(63,169,255,0.16), transparent 74%)",
            }}
          />
          <div className="awakening-ring" aria-hidden="true" />

          <motion.div
            className="relative w-full max-w-[520px]"
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            transition={{
              duration: reduceMotion ? 0.12 : 0.32,
              ease: [0.22, 1, 0.36, 1],
            }}
          >
            <SystemPanel
              tone={phase === "ready" ? "gold" : "default"}
              shimmer={phase === "ready"}
              className="awakening-panel w-full"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="hunter-mono inline-flex items-center gap-2 text-[11px] tracking-[0.14em] text-[#7CC7FF] uppercase">
                  <span
                    className="sys-toast-glyph inline-flex h-5 w-5 items-center justify-center text-[11px] font-bold"
                    style={{
                      color: "#05070F",
                      backgroundColor: phase === "ready" ? "#F5C451" : "#3FA9FF",
                    }}
                    aria-hidden="true"
                  >
                    !
                  </span>
                  System Notification
                </span>
                {phase !== "ready" ? (
                  <button
                    type="button"
                    onClick={() => finish(true)}
                    className="hp-btn hp-btn-ghost hp-btn-sm min-h-11"
                  >
                    {phase === "intro" ? "Skip intro" : "Skip for now"}
                  </button>
                ) : null}
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {phase === "intro" ? (
                  <motion.div
                    key="intro"
                    initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: reduceMotion ? 0.12 : 0.22 }}
                  >
                    <p className="hunter-orbital mt-6 text-[11px] tracking-[0.14em] text-[#7CC7FF] uppercase">
                      Awakening
                    </p>
                    <h2 className="hunter-display mt-2 text-[clamp(30px,8vw,46px)] leading-[1.02] font-bold tracking-[0.06em] text-[#DCEBFF]">
                      You have been registered
                      <span className="block text-[#F5C451] drop-shadow-[0_0_18px_rgba(245,196,81,0.35)]">
                        as a Player
                      </span>
                    </h2>

                    <div className="awakening-lines mt-6" aria-live="polite">
                      {INTRO_LINES.map((line, index) => {
                        const text = reduceMotion
                          ? line
                          : index < lineIndex
                            ? line
                            : index === lineIndex
                              ? line.slice(0, charCount)
                              : "";
                        if (!reduceMotion && index > lineIndex) return null;
                        const typing =
                          !reduceMotion && index === lineIndex && charCount < line.length;
                        return (
                          <p
                            key={line}
                            className="awakening-line"
                            data-current={index === lineIndex ? "true" : undefined}
                          >
                            {text}
                            {typing ? (
                              <span className="awakening-cursor" aria-hidden="true" />
                            ) : null}
                          </p>
                        );
                      })}
                    </div>

                    <div className="awakening-meta mt-6 flex flex-wrap items-center gap-x-5 gap-y-2">
                      <span>
                        <span className="hp-label block text-[11px]">Initial rank</span>
                        <span className="hunter-mono text-[11px] font-bold text-[#DCEBFF]">
                          E · Initiate
                        </span>
                      </span>
                      <span>
                        <span className="hp-label block text-[11px]">Status</span>
                        <span className="hunter-mono text-[11px] font-bold text-[#F5C451]">
                          LV 1 · 0 / 100 XP
                        </span>
                      </span>
                      <span>
                        <span className="hp-label block text-[11px]">First quest</span>
                        <span className="hunter-mono text-[11px] font-bold text-[#7CC7FF]">
                          Ready
                        </span>
                      </span>
                    </div>

                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                      <p className="hunter-mono text-[11px] tracking-[0.14em] text-[#8FA9CC] uppercase">
                        {introDone || reduceMotion ? "Press Enter to continue" : "Typing…"}
                      </p>
                      <button
                        type="button"
                        onClick={() => setPhase("name")}
                        disabled={!introDone && !reduceMotion}
                        className="hp-btn hp-btn-gold min-h-11 w-full sm:w-auto"
                      >
                        Continue
                        <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                ) : null}

                {phase === "name" ? (
                  <motion.div
                    key="name"
                    initial={reduceMotion ? false : { opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8 }}
                    transition={{ duration: reduceMotion ? 0.12 : 0.22 }}
                  >
                    <p className="hunter-orbital mt-6 text-[11px] tracking-[0.14em] text-[#7CC7FF] uppercase">
                      Player Registration
                    </p>
                    <h2 className="hunter-display mt-2 text-[clamp(28px,7.5vw,42px)] leading-[1.04] font-bold tracking-[0.06em] text-[#DCEBFF]">
                      What should the System
                      <span className="block text-[#F5C451]">call you?</span>
                    </h2>
                    <p className="sys-msg mt-4 text-[12px]" data-tone="cyan">
                      [Register your name, Hunter.]
                    </p>

                    <form onSubmit={handleNameSubmit} className="mt-5">
                      <label htmlFor="awakening-name" className="hp-label mb-2 block">
                        Hunter name
                      </label>
                      <div className="flex flex-col gap-2 sm:flex-row">
                        <input
                          ref={inputRef}
                          id="awakening-name"
                          value={name}
                          onChange={(event) => {
                            setName(event.target.value);
                            if (error) setError(null);
                          }}
                          maxLength={40}
                          disabled={pending}
                          autoComplete="off"
                          placeholder="Type your name"
                          aria-invalid={error ? true : undefined}
                          aria-describedby={error ? "awakening-name-error" : undefined}
                          className="hp-input hunter-display min-h-11 flex-1 !py-0 text-[16px] font-bold tracking-[0.08em] uppercase"
                        />
                        <button
                          type="submit"
                          disabled={pending || name.trim().length === 0}
                          className="hp-btn hp-btn-gold min-h-11 shrink-0"
                        >
                          <Check className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
                          {pending ? "Registering…" : "Begin"}
                        </button>
                      </div>
                      {error ? (
                        <p
                          id="awakening-name-error"
                          role="alert"
                          className="hunter-mono mt-2 text-[11px] text-[#FF8A95]"
                        >
                          {error}
                        </p>
                      ) : null}
                      <p className="hunter-mono mt-3 text-[11px] leading-relaxed text-[#8FA9CC]">
                        You can change this anytime in the Status window. Name stays on this device.
                      </p>
                    </form>
                  </motion.div>
                ) : null}

                {phase === "ready" ? (
                  <motion.div
                    key="ready"
                    initial={reduceMotion ? false : { opacity: 0, scale: 0.97 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ duration: reduceMotion ? 0.12 : 0.3 }}
                  >
                    <p className="hunter-orbital mt-6 text-[11px] tracking-[0.14em] text-[#F5C451] uppercase">
                      Awakened
                    </p>
                    <h2 className="hunter-display mt-2 text-[clamp(34px,9vw,54px)] leading-[1.02] font-bold tracking-[0.08em] text-[#F5C451] drop-shadow-[0_0_20px_rgba(245,196,81,0.35)]">
                      Player Registered
                    </h2>
                    <div className="awakening-lines mt-5">
                      <p className="awakening-line">[Welcome, {savedName || initialName}.]</p>
                      <p className="awakening-line">[Your first Daily Quest is waiting.]</p>
                    </div>
                    <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-2">
                      <span className="hunter-mono border border-[#F5C451]/40 bg-[#F5C451]/8 px-2 py-1 text-[11px] font-bold tracking-[0.14em] text-[#F5C451] uppercase">
                        LV 1
                      </span>
                      <span className="hunter-mono border border-[#3FA9FF]/30 bg-[#3FA9FF]/8 px-2 py-1 text-[11px] font-bold tracking-[0.14em] text-[#7CC7FF] uppercase">
                        Rank E · Initiate
                      </span>
                      <span className="hunter-mono text-[11px] text-[#8FA9CC]">
                        4 objectives · +150 XP reward
                      </span>
                    </div>
                    <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
                      <p className="hunter-mono text-[11px] tracking-[0.14em] text-[#8FA9CC] uppercase">
                        Registration complete
                      </p>
                      <button
                        type="button"
                        onClick={() => finish(false, savedName)}
                        className="hp-btn hp-btn-gold min-h-11 w-full sm:w-auto"
                      >
                        Enter the System
                        <ArrowRight className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
                      </button>
                    </div>
                  </motion.div>
                ) : null}
              </AnimatePresence>
            </SystemPanel>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}
