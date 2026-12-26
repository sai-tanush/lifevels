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
  },
  {
    key: "lunch",
    title: "Log expense",
    detail: "₹240 for lunch, Food",
    confirmLabel: "Confirm",
  },
] as const;

const STATUS_LABEL: Record<ActionStatus, string> = {
  pending: "Pending",
  confirmed: "Confirmed",
  editing: "Editing",
  rejected: "Rejected",
};

export function AgentDemo() {
  const chatRef = React.useRef<HTMLDivElement>(null);
  const [typed, setTyped] = React.useState(PROMPT);
  const [statuses, setStatuses] = React.useState<Record<string, ActionStatus>>({
    walk: "pending",
    lunch: "pending",
  });

  React.useEffect(() => {
    const node = chatRef.current;
    if (!node) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const rect = node.getBoundingClientRect();
    if (rect.top < window.innerHeight && rect.bottom > 0) return;

    let timer: number | undefined;
    let started = false;
    let index = 0;

    function type() {
      if (started) return;
      started = true;
      index = 0;
      setTyped("");
      timer = window.setInterval(() => {
        index += 1;
        setTyped(PROMPT.slice(0, index));
        if (index >= PROMPT.length && timer) {
          window.clearInterval(timer);
          timer = undefined;
        }
      }, 38);
    }

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            type();
            observer.disconnect();
          }
        }
      },
      { threshold: 0.25 },
    );
    observer.observe(node);

    return () => {
      observer.disconnect();
      if (timer) window.clearInterval(timer);
    };
  }, []);

  function updateStatus(key: string, status: ActionStatus) {
    setStatuses((current) => ({ ...current, [key]: status }));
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
          ref={chatRef}
          className="min-w-0 rounded-xl border border-border bg-bg-subtle p-5 sm:p-6"
        >
          <div className="flex justify-end">
            <p className="max-w-[90%] rounded-lg border border-border bg-bg px-4 py-3 text-[14px] leading-relaxed text-text">
              {typed}
              {typed.length < PROMPT.length ? (
                <span className="ml-0.5 inline-block h-4 w-px bg-accent align-middle" aria-hidden="true" />
              ) : null}
            </p>
          </div>

          <p className="mt-5 text-[12px] text-text-muted">Lifevels drafted two actions</p>

          <ul className="mt-2 space-y-3">
            {ACTIONS.map((action) => {
              const status = statuses[action.key];
              return (
                <li key={action.key} className="rounded-lg border border-border bg-bg p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[14px] font-semibold leading-snug text-text">
                        {action.title}
                      </p>
                      <p className="mt-1 text-[13px] leading-snug text-text-muted">{action.detail}</p>
                    </div>
                    <span
                      role="status"
                      className={`shrink-0 text-[12px] ${
                        status === "pending"
                          ? "text-text-muted"
                          : status === "rejected"
                            ? "text-danger"
                            : "text-accent-text"
                      }`}
                    >
                      {STATUS_LABEL[status]}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => updateStatus(action.key, "confirmed")}
                      className="inline-flex h-11 items-center rounded-md border border-accent bg-accent-solid px-3 text-[13px] font-medium text-on-accent transition-colors duration-150 ease-out hover:bg-accent-solid-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:bg-accent-solid-hover sm:h-9 sm:px-3.5"
                    >
                      {action.confirmLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(action.key, "editing")}
                      className="inline-flex h-11 items-center rounded-md border border-border bg-bg px-3 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:bg-bg-muted sm:h-9 sm:px-3.5"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => updateStatus(action.key, "rejected")}
                      className="inline-flex h-11 items-center rounded-md border border-border bg-bg px-3 text-[13px] font-medium text-text transition-colors duration-150 ease-out hover:bg-bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:bg-bg-muted sm:h-9 sm:px-3.5"
                    >
                      Reject
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>

          <p className="mt-4 text-[12px] leading-relaxed text-text-muted">
            Money always asks. Auto-apply stays off unless you turn it on for simple non-money
            tools.
          </p>
        </div>
      </div>
    </section>
  );
}
