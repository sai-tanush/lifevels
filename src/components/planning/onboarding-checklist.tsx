"use client";

import * as React from "react";
import Link from "next/link";
import { Check, ChevronRight, X } from "lucide-react";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { cn } from "@/lib/utils";

export type OnboardingItem = {
  key: string;
  label: string;
  href: string;
  done: boolean;
};

const DISMISS_KEY = "planner:onboarding-dismissed";

export function OnboardingChecklist({ items }: { items: OnboardingItem[] }) {
  const [dismissed, setDismissed] = React.useState(false);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(DISMISS_KEY) === "1") setDismissed(true);
    } catch {
      // ignore unavailable storage
    }
  }, []);

  const doneCount = items.filter((item) => item.done).length;
  if (dismissed || doneCount === items.length) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      // ignore unavailable storage
    }
  };

  return (
    <section
      aria-label="Getting started"
      className="mb-8 rounded-lg border border-border bg-bg-subtle p-4 md:mb-12 md:p-5"
    >
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
            <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
              Get Planvell set up
            </h2>
            <span className="text-[12px] tabular-nums text-text-muted">
              {doneCount} of {items.length} done
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-text-muted">
            A few steps to make the dashboard yours.
          </p>
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss setup checklist"
          className="-mr-2 -mt-2 flex h-11 w-11 shrink-0 items-center justify-center rounded-md text-text-muted transition-colors duration-150 ease-out hover:bg-bg-muted hover:text-text md:-mr-1 md:-mt-1 md:h-8 md:w-8"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      <ProgressBar
        value={doneCount}
        max={items.length}
        hideLabel
        size="thin"
        label="Setup progress"
        className="mt-3"
      />

      <ul className="mt-3 grid gap-0.5 @min-[700px]:grid-cols-2 @min-[700px]:gap-x-4">
        {items.map((item) => (
          <li key={item.key}>
            <Link
              href={item.href}
              className="group flex min-h-11 items-center gap-2.5 rounded-md px-1.5 py-1.5 text-[13px] transition-colors duration-150 ease-out hover:bg-bg md:min-h-9"
            >
              <span
                className={cn(
                  "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                  item.done
                    ? "border-success bg-success text-bg"
                    : "border-border bg-bg text-transparent",
                )}
                aria-hidden="true"
              >
                <Check className="h-2.5 w-2.5" strokeWidth={3} />
              </span>
              <span
                className={cn(
                  "min-w-0 flex-1 truncate",
                  item.done ? "text-text-muted line-through" : "text-text",
                )}
              >
                {item.label}
              </span>
              {item.done ? (
                <span className="shrink-0 text-[11px] text-text-muted">Done</span>
              ) : (
                <ChevronRight
                  className="h-4 w-4 shrink-0 text-text-muted/70 transition-colors duration-150 ease-out group-hover:text-text"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              )}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
