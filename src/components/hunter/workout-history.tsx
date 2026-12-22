"use client";

import * as React from "react";
import { ChevronDown, ChevronUp, Dumbbell } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { formatNumber } from "./format";
import { FromStravaBadge, useStravaImportMarks } from "./strava-badge";

type HistoryWorkout = {
  id: string;
  date: string;
  type: string;
  durationMin: number | null;
  xpAwarded: number;
  volumeKg: number;
  setCount: number;
};

const COLLAPSED_COUNT = 8;

function parseISODate(value: string): Date {
  const [year, month, day] = value.split("-").map(Number);
  return new Date(Date.UTC(year ?? 1970, (month ?? 1) - 1, day ?? 1));
}

function weekKey(date: string): string {
  const value = parseISODate(date);
  const day = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() - (day - 1));
  return value.toISOString().slice(0, 10);
}

function isoWeekNumber(date: string): number {
  const value = parseISODate(date);
  const day = value.getUTCDay() || 7;
  value.setUTCDate(value.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(value.getUTCFullYear(), 0, 1));
  return Math.ceil(((value.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

type WeekGroup = {
  key: string;
  week: number;
  workouts: HistoryWorkout[];
  volumeKg: number;
};

export function WorkoutHistory({ history }: { history: HistoryWorkout[] }) {
  const [expanded, setExpanded] = React.useState(false);
  const visible = React.useMemo(
    () => (expanded ? history : history.slice(0, COLLAPSED_COUNT)),
    [expanded, history],
  );
  const groups = React.useMemo<WeekGroup[]>(() => {
    const result: WeekGroup[] = [];
    for (const workout of visible) {
      const key = weekKey(workout.date);
      let group = result.find((item) => item.key === key);
      if (!group) {
        group = { key, week: isoWeekNumber(workout.date), workouts: [], volumeKg: 0 };
        result.push(group);
      }
      group.workouts.push(workout);
      group.volumeKg += workout.volumeKg;
    }
    return result;
  }, [visible]);
  const hasMore = history.length > COLLAPSED_COUNT;
  const visibleIds = React.useMemo(() => visible.map((workout) => workout.id), [visible]);
  const stravaMarks = useStravaImportMarks(visibleIds);

  return (
    <div>
      <div className="space-y-4">
        {groups.map((group) => (
          <section key={group.key} aria-label={`Week ${group.week}`}>
            <div className="mb-1.5 flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="hunter-mono text-[11px] font-bold tracking-[0.14em] text-[#7CC7FF] uppercase">
                Week {group.week}
              </span>
              <span className="hunter-mono text-[11px] text-[#8FA9CC]">
                · {group.workouts.length} {group.workouts.length === 1 ? "session" : "sessions"} ·{" "}
                {formatNumber(group.volumeKg)} kg
              </span>
              <span
                className="ml-1 hidden h-px flex-1 bg-gradient-to-r from-[#3FA9FF]/30 to-transparent sm:block"
                aria-hidden="true"
              />
            </div>
            <ul className="divide-y divide-[#3FA9FF]/12 border-t border-[#3FA9FF]/10">
              {group.workouts.map((workout) => (
                <li
                  key={workout.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-0.5 py-2.5"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Dumbbell
                      className="h-4 w-4 shrink-0 text-[#3FA9FF]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="hunter-display truncate text-[13.5px] font-semibold text-[#DCEBFF]">
                        {workout.type} · {formatDate(workout.date)}
                      </p>
                      <p className="hunter-mono text-[11px] text-[#8FA9CC]">
                        {workout.durationMin ?? 0} min · {workout.setCount} set
                        {workout.setCount === 1 ? "" : "s"} ·{" "}
                        {workout.volumeKg > 0 ? `${formatNumber(workout.volumeKg)} kg` : "bodyweight"}
                      </p>
                      {stravaMarks[workout.id]?.imported ? (
                        <span className="mt-1 block">
                          <FromStravaBadge duplicate={stravaMarks[workout.id]?.duplicate} />
                        </span>
                      ) : null}
                    </div>
                  </div>
                  <span className="hunter-mono shrink-0 text-[11px] font-bold text-[#F5C451]">
                    +{workout.xpAwarded} XP
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>

      {hasMore ? (
        <div className="mt-4 flex justify-center">
          <button
            type="button"
            onClick={() => setExpanded((current) => !current)}
            aria-expanded={expanded}
            className="hp-btn hp-btn-ghost hp-btn-sm w-full sm:w-auto"
          >
            {expanded ? (
              <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            )}
            {expanded ? "Show less" : "Show all"}
            <span className="hunter-mono text-[11px] tracking-[0.08em] text-[#8FA9CC] normal-case">
              {expanded ? `${history.length} sessions` : `${history.length - COLLAPSED_COUNT} more`}
            </span>
          </button>
        </div>
      ) : null}
    </div>
  );
}
