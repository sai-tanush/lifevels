"use client";

import * as React from "react";
import Link from "next/link";
import { Check, Flame } from "lucide-react";
import type { FormState } from "@/lib/form-state";
import { areaColorVar } from "@/lib/area-colors";
import { resolveIcon } from "@/lib/icons";
import { cn } from "@/lib/utils";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TrackerSummary } from "@/server/services/trackers";
import { MiniHeatmap } from "./MiniHeatmap";
import { formatValue } from "./format";
import { useToast } from "@/components/lifeos/toast";
import { quickLogTrackerAction, toggleBoolTrackerAction } from "./actions";

type Optimistic = { weekTotal: number; loggedToday: boolean; todayTotal: number };

export function TrackerCard({ tracker, today }: { tracker: TrackerSummary; today: string }) {
  const Icon = resolveIcon(tracker.icon);
  const toast = useToast();
  const color = tracker.areaColor ? areaColorVar(tracker.areaColor) : "var(--accent)";
  const atMost = tracker.targetDirection === "at_most";
  const [optimistic, addOptimistic] = React.useOptimistic<Optimistic, Partial<Optimistic>>(
    { weekTotal: tracker.weekTotal, loggedToday: tracker.loggedToday, todayTotal: tracker.todayTotal },
    (state, patch) => ({ ...state, ...patch }),
  );

  const [state, formAction, pending] = React.useActionState(
    async (prev: FormState, formData: FormData): Promise<FormState> => {
      if (tracker.kind === "bool") {
        addOptimistic({
          loggedToday: !optimistic.loggedToday,
          weekTotal: Math.max(0, optimistic.weekTotal + (optimistic.loggedToday ? -1 : 1)),
        });
        try {
          return await toggleBoolTrackerAction(prev, formData);
        } catch {
          return { error: "Could not save the check-in. Try again." };
        }
      }
      const value = Number(String(formData.get("value") ?? ""));
      if (Number.isFinite(value) && value > 0) {
        addOptimistic({
          weekTotal: optimistic.weekTotal + value,
          loggedToday: true,
          todayTotal: (optimistic.loggedToday ? optimistic.todayTotal : 0) + value,
        });
      }
      try {
        return await quickLogTrackerAction(prev, formData);
      } catch {
        return { error: "Could not save the log. Try again." };
      }
    },
    undefined,
  );

  const formRef = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => {
    if (state?.success) formRef.current?.reset();
    if (state?.error) toast.error(state.error);
  }, [state, toast]);

  const limit = atMost && tracker.targetValue != null && tracker.targetValue > 0
    ? tracker.targetValue
    : null;
  const overLimit =
    limit != null &&
    optimistic.loggedToday &&
    optimistic.todayTotal > limit + 1e-9;
  const weekTarget = tracker.weekTarget;
  const progressValue = atMost ? optimistic.todayTotal : optimistic.weekTotal;
  const progressMax = atMost
    ? limit ?? Math.max(optimistic.todayTotal, 1)
    : weekTarget && weekTarget > 0
      ? weekTarget
      : Math.max(optimistic.weekTotal, 1);
  const valueLabel = atMost
    ? limit != null
      ? `${formatValue(optimistic.todayTotal)} / ${formatValue(limit)}${tracker.unit ? ` ${tracker.unit}` : ""}`
      : `${formatValue(optimistic.todayTotal)}${tracker.unit ? ` ${tracker.unit}` : ""}`
    : weekTarget && weekTarget > 0
      ? `${formatValue(optimistic.weekTotal)} / ${formatValue(weekTarget)}${tracker.unit ? ` ${tracker.unit}` : ""}`
      : `${formatValue(optimistic.weekTotal)}${tracker.unit ? ` ${tracker.unit}` : ""}`;
  const placeholder = tracker.unit || "Value";
  const progressColor = overLimit ? "var(--danger)" : color;

  return (
    <li className="py-4 first:pt-2">
      <div className="grid grid-cols-1 gap-y-3 @min-[640px]:grid-cols-[minmax(0,1fr)_auto_auto] @min-[640px]:items-center @min-[640px]:gap-x-6 @min-[640px]:gap-y-2">
        <div className="flex min-w-0 items-start gap-3 @min-[640px]:col-start-1 @min-[640px]:row-start-1">
          <span
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-bg-muted text-text-muted"
            aria-hidden="true"
          >
            <Icon className="h-4 w-4" strokeWidth={1.75} />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <Link
                href={`/hobbies/${tracker.id}`}
                className="truncate text-[14px] font-medium text-text underline-offset-4 transition-colors duration-150 ease-out hover:underline"
              >
                {tracker.name}
              </Link>
              {tracker.areaName ? (
                <span className="flex items-center gap-1.5 text-[12px] text-text-muted">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: color }}
                    aria-hidden="true"
                  />
                  {tracker.areaName}
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1 text-[12px] tabular-nums text-text-muted">
                <span aria-hidden="true">·</span>
                {tracker.currentStreak > 0 ? (
                  <>
                    <Flame className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    {tracker.currentStreak} {tracker.streakUnit} streak
                  </>
                ) : (
                  "No streak yet"
                )}
              </span>
            </div>
          </div>
        </div>

        <div
          className="w-full @min-[640px]:col-start-2 @min-[640px]:row-span-2 @min-[640px]:row-start-1 @min-[640px]:w-auto"
          aria-hidden="true"
        >
          <MiniHeatmap data={tracker.mini} today={today} color={color} />
        </div>

        <div className="min-w-0 @min-[640px]:col-start-1 @min-[640px]:row-start-2">
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
            <span>{atMost ? "Today" : "This week"}</span>
            <span className="tabular-nums">{valueLabel}</span>
          </div>
          <ProgressBar
            value={progressValue}
            max={progressMax}
            hideLabel
            label={atMost ? `${tracker.name} today` : `${tracker.name} this week`}
            color={progressColor}
          />
          {atMost ? (
            <p
              className={cn(
                "mt-1 text-[12px]",
                overLimit
                  ? "text-danger"
                  : optimistic.loggedToday
                    ? "text-success"
                    : "text-text-muted",
              )}
            >
              {limit == null
                ? "No daily limit set"
                : overLimit
                  ? "Over limit"
                  : optimistic.loggedToday
                    ? "Within limit"
                    : "Not logged yet"}
            </p>
          ) : null}
        </div>

        <div className="w-full @min-[640px]:col-start-3 @min-[640px]:row-span-2 @min-[640px]:row-start-1 @min-[640px]:w-auto">
          {tracker.kind === "bool" ? (
            <form ref={formRef} action={formAction}>
              <input type="hidden" name="trackerId" value={tracker.id} />
              <input type="hidden" name="date" value={today} />
              <Button
                type="submit"
                variant={optimistic.loggedToday ? "default" : "outline"}
                size="sm"
                disabled={pending}
                aria-pressed={optimistic.loggedToday}
                className={cn(
                  "h-11 w-full min-w-[104px] @min-[640px]:h-9 @min-[640px]:w-auto",
                  optimistic.loggedToday &&
                    "border border-success/50 bg-success/10 text-text hover:bg-success/15",
                )}
              >
                {optimistic.loggedToday ? (
                  <>
                    <Check className="h-4 w-4 text-success" strokeWidth={1.75} aria-hidden="true" />
                    Done today
                  </>
                ) : (
                  "Log"
                )}
              </Button>
            </form>
          ) : (
            <form
              ref={formRef}
              action={formAction}
              className="flex w-full flex-col gap-1 @min-[640px]:w-auto"
            >
              <div className="flex w-full items-center gap-2 @min-[640px]:w-auto">
                <input type="hidden" name="trackerId" value={tracker.id} />
                <input type="hidden" name="date" value={today} />
                <Input
                  name="value"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  required
                  placeholder={placeholder}
                  aria-label={`${tracker.name} value for today`}
                  className="h-11 min-w-0 flex-1 px-2 text-right tabular-nums placeholder:text-[12px] @min-[640px]:h-9 @min-[640px]:w-[88px] @min-[640px]:flex-none"
                  disabled={pending}
                />
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  className="h-11 min-w-[64px] @min-[640px]:h-9 @min-[640px]:min-w-[52px]"
                >
                  {pending ? "…" : "Log"}
                </Button>
              </div>
            </form>
          )}
        </div>
      </div>
    </li>
  );
}
