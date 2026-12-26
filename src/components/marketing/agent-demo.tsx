"use client";

import * as React from "react";

type ActionStatus = "pending" | "confirmed" | "editing" | "rejected";

const PROMPT = "Log 2 km walk and ₹240 lunch";

const ACTIONS = [
  {
    key: "walk",
    title: "Log walk",
    detail: "2 km, Health",
    confirmLabel: "Confirm",
    logged: "Walk logged",
  },
  {
    key: "lunch",
    title: "Log expense",
    detail: "₹240 for lunch, Food",
    confirmLabel: "Confirm",
    logged: "Expense logged",
  },
] as const;

type ActionKey = (typeof ACTIONS)[number]["key"];

const DEFAULT_STATUSES: Record<ActionKey, ActionStatus> = {
  walk: "pending",
  lunch: "pending",
};

const DEFAULT_DETAILS: Record<ActionKey, string> = {
  walk: ACTIONS[0].detail,
  lunch: ACTIONS[1].detail,
};

const STATUS_LABEL: Record<ActionStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  editing: "Editing",
  rejected: "Rejected",
};

const EASE_OUT_FALLBACK = "cubic-bezier(0.16, 1, 0.3, 1)";

function motionAllowed() {
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function cssEase(name: string, fallback: string) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return value || fallback;
}

function cssMs(name: string, fallback: number) {
  const value = Number.parseFloat(
    getComputedStyle(document.documentElement).getPropertyValue(name),
  );
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function usePrefersReducedMotion() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReduced(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);
  return reduced;
}

function typingDelay(nextIndex: number) {
  const base = 40 + (((nextIndex * 37 + 11) % 51) | 0);
  const char = PROMPT[nextIndex];
  const previous = PROMPT[nextIndex - 1];
  const pause = char === " " || previous === " " || char === "," ? 22 : 0;
  return Math.min(90, base + pause);
}

function CheckMark({ className = "" }: { className?: string }) {
  const ref = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    const node = ref.current;
    if (!node || typeof node.animate !== "function" || !motionAllowed()) return;
    node.animate(
      [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
      {
        duration: 280,
        easing: cssEase("--ease-out", EASE_OUT_FALLBACK),
        fill: "backwards",
      },
    );
  }, []);

  return (
    <span ref={ref} aria-hidden="true" className={`inline-flex ${className}`}>
      <svg
        viewBox="0 0 16 16"
        className="h-4 w-4"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M3.5 8.5l3 3 6-6" />
      </svg>
    </span>
  );
}

function StrikeLine() {
  const ref = React.useRef<HTMLSpanElement>(null);

  React.useEffect(() => {
    const node = ref.current;
    if (!node || typeof node.animate !== "function" || !motionAllowed()) return;
    node.animate([{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], {
      duration: cssMs("--dur-2", 240),
      easing: cssEase("--ease-out", EASE_OUT_FALLBACK),
      fill: "backwards",
    });
  }, []);

  return (
    <span
      ref={ref}
      data-strike=""
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-1/2 h-px origin-left bg-danger"
    />
  );
}

function MiniToast({ message, leaving }: { message: string; leaving: boolean }) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const node = ref.current;
    if (!node || typeof node.animate !== "function" || !motionAllowed()) return;
    node.animate(
      [
        { opacity: 0, transform: "translateY(8px)" },
        { opacity: 1, transform: "translateY(0px)" },
      ],
      { duration: cssMs("--dur-2", 240), easing: cssEase("--ease-out", EASE_OUT_FALLBACK) },
    );
  }, []);

  return (
    <div
      ref={ref}
      role="status"
      style={{
        opacity: leaving ? 0 : 1,
        transform: leaving ? "translateY(4px)" : "translateY(0px)",
        transitionProperty: "opacity, transform",
        transitionDuration: "var(--dur-1, 150ms)",
        transitionTimingFunction: "var(--ease-in-out, cubic-bezier(0.65, 0, 0.35, 1))",
      }}
      className="pointer-events-none flex items-center gap-2 rounded-md border border-border bg-bg px-3 py-2 text-[12px] font-medium text-text shadow-[var(--shadow-popover)] motion-reduce:transition-none"
    >
      <CheckMark className="text-success" />
      {message}
    </div>
  );
}

export function AgentDemo() {
  const [typed, setTyped] = React.useState(PROMPT);
  const [chipsVisible, setChipsVisible] = React.useState(true);
  const [visible, setVisible] = React.useState(false);
  const [run, setRun] = React.useState(0);
  const [statuses, setStatuses] = React.useState<Record<ActionKey, ActionStatus>>({
    ...DEFAULT_STATUSES,
  });
  const [details, setDetails] = React.useState<Record<ActionKey, string>>({
    ...DEFAULT_DETAILS,
  });
  const [drafts, setDrafts] = React.useState<Record<ActionKey, string>>({
    ...DEFAULT_DETAILS,
  });
  const [toast, setToast] = React.useState<{ message: string; leaving: boolean } | null>(null);
  const reduced = usePrefersReducedMotion();

  const sectionRef = React.useRef<HTMLDivElement>(null);
  const inputRefs = React.useRef<Partial<Record<ActionKey, HTMLInputElement | null>>>({});
  const editButtonRefs = React.useRef<Partial<Record<ActionKey, HTMLButtonElement | null>>>({});
  const resultRefs = React.useRef<Partial<Record<ActionKey, HTMLDivElement | null>>>({});
  const prevEditingRef = React.useRef<ActionKey | null>(null);
  const toastTimers = React.useRef<{ hide?: number; remove?: number }>({});

  const editingKey =
    (Object.keys(statuses) as ActionKey[]).find((key) => statuses[key] === "editing") ?? null;

  React.useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) setVisible(entry.isIntersecting);
      },
      { threshold: 0.2 },
    );
    observer.observe(section);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    if (!motionAllowed()) return;
    setTyped("");
    setChipsVisible(false);
  }, []);

  React.useEffect(() => {
    if (!reduced) return;
    setTyped(PROMPT);
    setChipsVisible(true);
  }, [reduced]);

  React.useEffect(() => {
    if (!motionAllowed() || !visible) return;
    if (typed.length >= PROMPT.length) {
      if (chipsVisible) return;
      const reveal = window.setTimeout(() => setChipsVisible(true), 90);
      return () => window.clearTimeout(reveal);
    }
    const timer = window.setTimeout(() => {
      setTyped(PROMPT.slice(0, typed.length + 1));
    }, typingDelay(typed.length));
    return () => window.clearTimeout(timer);
  }, [typed, visible, chipsVisible, run]);

  React.useEffect(() => {
    if (editingKey && editingKey !== prevEditingRef.current) {
      inputRefs.current[editingKey]?.focus();
    }
    prevEditingRef.current = editingKey;
  }, [editingKey]);

  React.useEffect(
    () => () => {
      const timers = toastTimers.current;
      if (timers.hide) window.clearTimeout(timers.hide);
      if (timers.remove) window.clearTimeout(timers.remove);
    },
    [],
  );

  function clearToastTimers() {
    const timers = toastTimers.current;
    if (timers.hide) {
      window.clearTimeout(timers.hide);
      timers.hide = undefined;
    }
    if (timers.remove) {
      window.clearTimeout(timers.remove);
      timers.remove = undefined;
    }
  }

  function showToast(message: string) {
    clearToastTimers();
    setToast({ message, leaving: false });
    const timers = toastTimers.current;
    timers.hide = window.setTimeout(() => {
      timers.hide = undefined;
      setToast((current) => (current ? { ...current, leaving: true } : current));
      timers.remove = window.setTimeout(() => {
        timers.remove = undefined;
        setToast(null);
      }, 150);
    }, 3600);
  }

  function startEdit(key: ActionKey) {
    setDrafts((current) => ({ ...current, [key]: details[key] }));
    setStatuses((current) => {
      const next = { ...current };
      for (const actionKey of Object.keys(next) as ActionKey[]) {
        if (actionKey !== key && next[actionKey] === "editing") next[actionKey] = "pending";
      }
      next[key] = "editing";
      return next;
    });
  }

  function saveEdit(key: ActionKey) {
    const nextValue = drafts[key].trim() || details[key];
    setDetails((current) => ({ ...current, [key]: nextValue }));
    setDrafts((current) => ({ ...current, [key]: nextValue }));
    setStatuses((current) => ({ ...current, [key]: "pending" }));
    window.requestAnimationFrame(() => editButtonRefs.current[key]?.focus());
  }

  function cancelEdit(key: ActionKey) {
    setDrafts((current) => ({ ...current, [key]: details[key] }));
    setStatuses((current) => ({ ...current, [key]: "pending" }));
    window.requestAnimationFrame(() => editButtonRefs.current[key]?.focus());
  }

  function confirmAction(key: ActionKey) {
    const action = ACTIONS.find((item) => item.key === key);
    setStatuses((current) => ({ ...current, [key]: "confirmed" }));
    if (action) showToast(action.logged);
    window.requestAnimationFrame(() => resultRefs.current[key]?.focus());
  }

  function rejectAction(key: ActionKey) {
    setStatuses((current) => ({ ...current, [key]: "rejected" }));
    window.requestAnimationFrame(() => resultRefs.current[key]?.focus());
  }

  function replay() {
    clearToastTimers();
    setToast(null);
    setStatuses({ ...DEFAULT_STATUSES });
    setDetails({ ...DEFAULT_DETAILS });
    setDrafts({ ...DEFAULT_DETAILS });
    if (!motionAllowed()) {
      setTyped(PROMPT);
      setChipsVisible(true);
      return;
    }
    setTyped("");
    setChipsVisible(false);
    setRun((current) => current + 1);
  }

  return (
    <section id="agent" aria-labelledby="agent-title" className="border-t border-border bg-bg">
      <div className="mx-auto grid w-full max-w-[1280px] gap-12 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-16 lg:px-10 lg:py-24">
        <div className="min-w-0">
          <h2
            id="agent-title"
            className="min-w-0 max-w-[13ch] break-words font-marketing text-[clamp(2.25rem,5vw,4rem)] font-extrabold leading-[0.98] tracking-[-0.04em] text-text"
          >
            An agent that asks first.
          </h2>
          <div className="mt-6 max-w-[46ch] space-y-4 text-pretty text-[16px] leading-relaxed text-text-muted">
            <p>
              Ask Lifevels to read your day, add tasks, log habits, append journal entries, record
              expenses or log workouts.
            </p>
            <p>
              Every change waits for Confirm, Edit or Reject. Money actions always ask, auto-apply
              is opt-in for only the simple non-money tools you pick, and voice input transcribes
              on-device in English, Hindi and Hinglish.
            </p>
          </div>
        </div>

        <div
          ref={sectionRef}
          className="relative min-w-0 rounded-xl border border-border bg-bg-subtle p-5 sm:p-6"
        >
          <div className="flex items-center justify-between gap-3">
            <p className="text-[12px] text-text-muted">Example prompt</p>
            <button
              type="button"
              onClick={replay}
              className="inline-flex h-11 items-center rounded-md border border-border bg-bg px-3 text-[13px] font-medium text-text transition-[background-color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none sm:h-9"
            >
              Replay
            </button>
          </div>

          <div className="mt-4 flex justify-end">
            <p
              data-prompt={PROMPT}
              className="relative max-w-[90%] rounded-lg border border-border bg-bg px-4 py-3 text-[14px] leading-relaxed text-text after:invisible after:block after:content-[attr(data-prompt)]"
            >
              <span className="absolute inset-0 flex items-center px-4 py-3">
                <span>{typed}</span>
                {typed.length < PROMPT.length ? (
                  <span
                    aria-hidden="true"
                    data-typing-caret=""
                    className="ml-0.5 inline-block h-4 w-px animate-pulse bg-accent motion-reduce:animate-none"
                  />
                ) : null}
              </span>
            </p>
          </div>

          <p className="mt-5 text-[12px] text-text-muted">Lifevels drafted two actions</p>

          <ul className="mt-2 space-y-3">
            {ACTIONS.map((action, index) => {
              const status = statuses[action.key];
              const rejected = status === "rejected";
              const chipsTransition = chipsVisible && !reduced;
              return (
                <li
                  key={action.key}
                  data-action={action.key}
                  data-status={status}
                  style={{
                    opacity: chipsVisible ? 1 : 0,
                    transform: chipsVisible ? "translateY(0px)" : "translateY(8px)",
                    transitionProperty: "opacity, transform",
                    transitionDuration: chipsTransition ? "var(--dur-2, 240ms)" : "0ms",
                    transitionTimingFunction: "var(--ease-out, cubic-bezier(0.16, 1, 0.3, 1))",
                    transitionDelay: chipsTransition ? `${90 + index * 70}ms` : "0ms",
                  }}
                  className="rounded-lg border border-border bg-bg p-4 motion-reduce:transition-none"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p
                        className={`text-[14px] font-semibold leading-snug ${
                          rejected ? "text-text-muted" : "text-text"
                        }`}
                      >
                        <span className="relative inline-block">
                          {action.title}
                          {rejected ? <StrikeLine /> : null}
                        </span>
                      </p>
                      <p
                        className={`mt-1 text-[13px] leading-snug ${
                          rejected
                            ? "text-text-muted line-through decoration-danger"
                            : "text-text-muted"
                        }`}
                      >
                        {details[action.key]}
                      </p>
                    </div>
                    <span
                      role="status"
                      className={`shrink-0 text-[12px] ${
                        status === "pending"
                          ? "text-text-muted"
                          : status === "rejected"
                            ? "text-danger"
                            : status === "confirmed"
                              ? "text-success"
                              : "text-accent-text"
                      }`}
                    >
                      {STATUS_LABEL[status]}
                    </span>
                  </div>

                  {status === "pending" ? (
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => confirmAction(action.key)}
                        className="inline-flex h-11 items-center rounded-md border border-accent bg-accent-solid px-3.5 text-[13px] font-medium text-on-accent transition-[background-color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none sm:h-9"
                      >
                        {action.confirmLabel}
                      </button>
                      <button
                        type="button"
                        ref={(node) => {
                          editButtonRefs.current[action.key] = node;
                        }}
                        onClick={() => startEdit(action.key)}
                        className="inline-flex h-11 items-center rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-[background-color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none sm:h-9"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => rejectAction(action.key)}
                        className="inline-flex h-11 items-center rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-[background-color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none sm:h-9"
                      >
                        Reject
                      </button>
                    </div>
                  ) : null}

                  {status === "editing" ? (
                    <form
                      className="mt-3"
                      onSubmit={(event) => {
                        event.preventDefault();
                        saveEdit(action.key);
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Escape") {
                          event.preventDefault();
                          cancelEdit(action.key);
                        }
                      }}
                    >
                      <label htmlFor={`agent-edit-${action.key}`} className="sr-only">
                        Edit {action.title.toLowerCase()}
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          id={`agent-edit-${action.key}`}
                          ref={(node) => {
                            inputRefs.current[action.key] = node;
                          }}
                          type="text"
                          value={drafts[action.key]}
                          onChange={(event) => {
                            const value = event.target.value;
                            setDrafts((current) => ({ ...current, [action.key]: value }));
                          }}
                          className="h-11 min-w-[10rem] flex-1 rounded-md border border-border bg-bg px-3 text-[13px] text-text transition-colors duration-[150ms] ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:h-9"
                        />
                        <button
                          type="submit"
                          className="inline-flex h-11 items-center rounded-md border border-accent bg-accent-solid px-3.5 text-[13px] font-medium text-on-accent transition-[background-color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none sm:h-9"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => cancelEdit(action.key)}
                          className="inline-flex h-11 items-center rounded-md border border-border bg-bg px-3.5 text-[13px] font-medium text-text transition-[background-color,transform] duration-[150ms] ease-[var(--ease-out,cubic-bezier(0.16,1,0.3,1))] hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:scale-[0.98] motion-reduce:transition-none sm:h-9"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : null}

                  {status === "confirmed" ? (
                    <div
                      ref={(node) => {
                        resultRefs.current[action.key] = node;
                      }}
                      tabIndex={-1}
                      className="mt-3 flex h-11 items-center gap-2 rounded-md text-[13px] font-medium text-success focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:h-9"
                    >
                      <CheckMark />
                      Logged
                    </div>
                  ) : null}

                  {status === "rejected" ? (
                    <div
                      ref={(node) => {
                        resultRefs.current[action.key] = node;
                      }}
                      tabIndex={-1}
                      className="mt-3 flex h-11 items-center rounded-md text-[13px] font-medium text-text-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:h-9"
                    >
                      Not logged
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>

          <p className="mt-4 text-[12px] leading-relaxed text-text-muted">
            Money always asks. Auto-apply stays off unless you turn it on for simple non-money
            tools.
          </p>

          {toast ? (
            <div className="pointer-events-none absolute inset-x-0 -bottom-5 z-10 flex justify-center px-4">
              <MiniToast key={toast.message} message={toast.message} leaving={toast.leaving} />
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}
