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
import { formatValue, suggestedQuickValue } from "./format";
import { quickLogTrackerAction, toggleBoolTrackerAction } from "./actions";

type Optimistic = { weekTotal: number; loggedToday: boolean };

export function TrackerCard({ tracker, today }: { tracker: TrackerSummary; today: string }) {
  const Icon = resolveIcon(tracker.icon);
  const color = tracker.areaColor ? areaColorVar(tracker.areaColor) : "var(--accent)";
  const [optimistic, addOptimistic] = React.useOptimistic<Optimistic, Partial<Optimistic>>(
    { weekTotal: tracker.weekTotal, loggedToday: tracker.loggedToday },
    (state, patch) => ({ ...state, ...patch }),
  );

  const [state, formAction, pending] = React.useActionState(
    async (prev: FormState, formData: FormData): Promise<FormState> => {
      if (tracker.kind === "bool") {
        addOptimistic({
          loggedToday: !optimistic.loggedToday,
          weekTotal: Math.max(0, optimistic.weekTotal + (optimistic.loggedToday ? -1 : 1)),
        });
        return toggleBoolTrackerAction(prev, formData);
      }
      const value = Number(String(formData.get("value") ?? ""));
      if (Number.isFinite(value) && value > 0) {
        addOptimistic({ weekTotal: optimistic.weekTotal + value });
      }
      return quickLogTrackerAction(prev, formData);
    },
    undefined,
  );

  const formRef = React.useRef<HTMLFormElement>(null);
  React.useEffect(() => {
    if (state?.success) formRef.current?.reset();
  }, [state]);

  const weekTarget = tracker.weekTarget;
  const progressMax = weekTarget && weekTarget > 0 ? weekTarget : Math.max(optimistic.weekTotal, 1);
  const valueLabel =
    weekTarget && weekTarget > 0
      ? `${formatValue(optimistic.weekTotal)} / ${formatValue(weekTarget)}${tracker.unit ? ` ${tracker.unit}` : ""}`
      : `${formatValue(optimistic.weekTotal)}${tracker.unit ? ` ${tracker.unit}` : ""}`;
  const placeholder = suggestedQuickValue(tracker.targetValue, tracker.targetPeriod);

  return (
    <li className="py-4 first:pt-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-start gap-3">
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
              </div>
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-text-muted">
                <span>{tracker.kind === "bool" ? "Done / day" : tracker.kind}</span>
                {tracker.targetValue != null && tracker.targetValue > 0 ? (
                  <span className="tabular-nums">
                    · target {formatValue(tracker.targetValue)}
                    {tracker.unit ? ` ${tracker.unit}` : ""}/{tracker.targetPeriod}
                  </span>
                ) : null}
                {tracker.currentStreak > 0 ? (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    · <Flame className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    {tracker.currentStreak} day{tracker.currentStreak === 1 ? "" : "s"}
                  </span>
                ) : (
                  <span>· no streak yet</span>
                )}
              </p>
            </div>
          </div>

          <div className="mt-3 pl-11">
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
              <span>This week</span>
              <span className="tabular-nums">{valueLabel}</span>
            </div>
            <ProgressBar
              value={optimistic.weekTotal}
              max={progressMax}
              hideLabel
              label={`${tracker.name} this week`}
              color={color}
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pl-11 sm:flex-nowrap sm:pl-0">
          <div className="shrink-0" aria-hidden="true">
            <MiniHeatmap data={tracker.mini} today={today} color={color} />
          </div>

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
                  "h-11 min-w-[104px] md:h-8",
                  optimistic.loggedToday && "bg-success text-white hover:bg-success/90",
                )}
              >
                <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                {optimistic.loggedToday ? "Done today" : "Log today"}
              </Button>
            </form>
          ) : (
            <form ref={formRef} action={formAction} className="flex flex-col items-stretch gap-1">
              <div className="flex items-center gap-1.5">
                <input type="hidden" name="trackerId" value={tracker.id} />
                <input type="hidden" name="date" value={today} />
                <Input
                  name="value"
                  type="number"
                  inputMode="decimal"
                  step="any"
                  min="0"
                  required
                  placeholder={placeholder || "0"}
                  aria-label={`${tracker.name} value for today`}
                  className="w-[76px] px-2 text-right tabular-nums"
                  disabled={pending}
                />
                {tracker.unit ? (
                  <span className="w-8 shrink-0 text-[12px] text-text-muted">{tracker.unit}</span>
                ) : null}
                <Button
                  type="submit"
                  variant="outline"
                  size="sm"
                  disabled={pending}
                  className="h-11 min-w-[44px] md:h-8"
                >
                  {pending ? "…" : "Log"}
                </Button>
              </div>
              {state?.error ? (
                <span role="alert" className="text-[12px] text-danger">
                  {state.error}
                </span>
              ) : null}
            </form>
          )}
        </div>
      </div>
    </li>
  );
}
