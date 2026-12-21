"use client";

import * as React from "react";
import { Check, ChevronRight, Sparkles, X } from "lucide-react";
import Link from "next/link";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { useToast } from "@/components/lifeos/toast";
import {
  checklistProgress,
  requiredChecklistItems,
  type OnboardingChecklistItem,
} from "@/lib/onboarding-checklist";
import { cn } from "@/lib/utils";

export type OnboardingItem = OnboardingChecklistItem;

export const ONBOARDING_DISMISS_KEY = "planner:onboarding-dismissed";
const COMPLETE_TOAST_KEY = "planner:onboarding-complete-toasted";

export function OnboardingChecklist({ items }: { items: OnboardingItem[] }) {
  const [dismissed, setDismissed] = React.useState(false);
  const [hidden, setHidden] = React.useState(false);
  const toast = useToast();
  const progress = checklistProgress(items);
  const required = requiredChecklistItems(items);
  const optional = items.filter((item) => item.optional);

  React.useEffect(() => {
    try {
      if (window.localStorage.getItem(ONBOARDING_DISMISS_KEY) === "1") setDismissed(true);
    } catch {
      // ignore unavailable storage
    }
  }, []);

  React.useEffect(() => {
    if (!progress.complete) return;
    setHidden(true);
    try {
      if (window.localStorage.getItem(COMPLETE_TOAST_KEY) === "1") return;
      window.localStorage.setItem(COMPLETE_TOAST_KEY, "1");
    } catch {
      // ignore unavailable storage
    }
    toast.success("Setup complete");
  }, [progress.complete, toast]);

  if (dismissed || progress.complete || hidden) return null;

  const dismiss = () => {
    setDismissed(true);
    try {
      window.localStorage.setItem(ONBOARDING_DISMISS_KEY, "1");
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
            <span className="flex items-center gap-1.5 text-[12px] tabular-nums text-text-muted">
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              {progress.done} of {progress.total} done
            </span>
          </div>
          <p className="mt-0.5 text-[13px] text-text-muted">
            A few steps to make the dashboard yours. Each one earns 25 XP.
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
        value={progress.done}
        max={progress.total}
        hideLabel
        size="thin"
        label="Setup progress"
        className="mt-3"
      />

      <ul className="mt-3 grid gap-0.5 @min-[700px]:grid-cols-2 @min-[700px]:gap-x-4">
        {required.map((item) => (
          <ChecklistRow key={item.key} item={item} />
        ))}
      </ul>

      {optional.length > 0 ? (
        <div className="mt-2 border-t border-border pt-1">
          {optional.map((item) => (
            <ChecklistRow key={item.key} item={item} />
          ))}
        </div>
      ) : null}
    </section>
  );
}

function ChecklistRow({ item }: { item: OnboardingItem }) {
  return (
    <li>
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
        {item.optional && !item.done ? (
          <span className="shrink-0 text-[11px] text-text-muted">Optional</span>
        ) : null}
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
  );
}
