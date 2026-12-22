import Link from "next/link";
import { ArrowRight, Target } from "lucide-react";
import { ChartEmpty, ChartFrame } from "@/components/charts/chart-frame";
import { GoalBars } from "@/components/charts/goal-bars";
import { LifeBalanceRadar } from "@/components/charts/lazy";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Section } from "@/components/lifeos/section";
import { formatDate } from "@/lib/dates";
import { formatPercent } from "@/lib/format";
import type { AnalyticsRange, GoalsAnalytics } from "@/server/services/analytics";
import { analyticsHref, type QueryState } from "./query";
import { NOT_ENOUGH_DATA } from "./shared";

function goalsTabLink(state: QueryState | undefined) {
  if (!state) return null;
  return (
    <Link
      href={analyticsHref(state, { tab: "goals" })}
      className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
    >
      Goals detail
      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
    </Link>
  );
}

export function GoalsView({
  goals,
  range,
  query,
  showTabLink = false,
}: {
  goals: GoalsAnalytics;
  range: AnalyticsRange;
  query?: QueryState;
  showTabLink?: boolean;
}) {
  if (goals.totals.total === 0 && goals.areas.length === 0) {
    return (
      <Section
        title="Goals"
        description={`${goals.totals.active} active · ${goals.totals.completed} completed.`}
        action={showTabLink ? goalsTabLink(query) : null}
      >
        <ChartEmpty
          message={NOT_ENOUGH_DATA}
          action={
            <Link
              href="/goals"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline"
            >
              <Target className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Plan goals
            </Link>
          }
        />
      </Section>
    );
  }
  const topArea = [...goals.areas].sort((a, b) => b.pct - a.pct)[0];
  const barsTakeaway =
    goals.areas.length > 0 && topArea
      ? `${topArea.name} leads at ${formatPercent(topArea.pct)} · ${goals.totals.completed} of ${goals.totals.total} goals completed in ${range.label}.`
      : `No goals overlap ${range.label} yet.`;
  const scored = [...goals.radar].sort((a, b) => b.score - a.score);
  const strongest = scored[0];
  const weakest = scored[scored.length - 1];
  const maxRadarScore = Math.max(0, ...goals.radar.map((area) => area.score));
  const hasRadar = goals.radar.some((area) => area.score > 0) && maxRadarScore >= 10;
  const radarTakeaway =
    hasRadar && strongest && weakest
      ? `Strongest: ${strongest.name} (${strongest.score}). Largest gap: ${weakest.name} (${weakest.score}).`
      : "Goal progress and logged activity combine into one balance score per area.";
  const atRiskTakeaway =
    goals.totals.active === 0
      ? "No active goals in this period."
      : goals.atRisk.length > 0
        ? `${goals.atRisk.length} active ${goals.atRisk.length === 1 ? "goal is" : "goals are"} behind the elapsed calendar.`
        : "Every active goal in this period is on pace with the calendar.";

  return (
    <Section
      title="Goals"
      description={`${goals.totals.active} active · ${goals.totals.completed} completed.`}
      action={showTabLink ? goalsTabLink(query) : null}
    >
      <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
        <ChartFrame title="Progress by area" takeaway={barsTakeaway}>
          {goals.areas.length > 0 ? (
            <GoalBars
              items={goals.areas.map((area) => ({
                key: area.key,
                label: area.name,
                color: area.color,
                pct: area.pct,
                valueLabel: `${formatPercent(area.pct)} · ${area.count} ${area.count === 1 ? "goal" : "goals"}`,
                hint: area.completed > 0 ? `${area.completed} completed` : undefined,
              }))}
            />
          ) : (
            <ChartEmpty
              message={NOT_ENOUGH_DATA}
              action={
                <Link
                  href="/goals"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline"
                >
                  <Target className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Plan goals
                </Link>
              }
            />
          )}
        </ChartFrame>

        <ChartFrame title="Life balance" takeaway={radarTakeaway}>
          {hasRadar ? (
            <div>
              <LifeBalanceRadar data={goals.radar} height={280} />
              <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2">
                {goals.radar.map((area) => (
                  <li
                    key={area.areaId}
                    className="flex items-center gap-1.5 text-[12px] tabular-nums"
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: area.color }}
                      aria-hidden="true"
                    />
                    <span className="min-w-0 flex-1 truncate text-text">{area.name}</span>
                    <span className="shrink-0 text-text-muted">{area.score}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ChartEmpty
              message={NOT_ENOUGH_DATA}
              action={
                <Link
                  href="/goals"
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline"
                >
                  <Target className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Plan goals
                </Link>
              }
            />
          )}
        </ChartFrame>
      </div>

      <div className="mt-10">
        <ChartFrame title="Goals at risk" takeaway={atRiskTakeaway}>
          {goals.atRisk.length > 0 ? (
            <ul>
              {goals.atRisk.map((goal) => (
                <li
                  key={goal.id}
                  className="border-t border-border py-3.5 first:border-t-0 first:pt-0"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                    <Link
                      href={`/goals/${goal.id}`}
                      className="min-w-0 text-[14px] font-medium text-text transition-colors duration-150 ease-out hover:text-accent-text"
                    >
                      {goal.title}
                    </Link>
                    <span className="shrink-0 text-[12px] tabular-nums text-text-muted">
                      <span className="text-text">{formatPercent(goal.pct)}</span> done vs{" "}
                      {formatPercent(goal.elapsedPct)} elapsed
                    </span>
                  </div>
                  <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-text-muted">
                    {goal.areaName ? (
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: goal.areaColor }}
                          aria-hidden="true"
                        />
                        {goal.areaName}
                      </span>
                    ) : null}
                    <span>ends {formatDate(goal.periodEnd)}</span>
                    <span>· {goal.gap.toFixed(0)} pts behind</span>
                  </p>
                  <ProgressBar
                    className="mt-2"
                    value={goal.pct}
                    max={100}
                    hideLabel
                    label={goal.title}
                    color={goal.areaColor}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[13px] text-text-muted">
              {goals.totals.active === 0
                ? "No active goals to track yet."
                : "No active goals are behind schedule in this period."}
            </p>
          )}
        </ChartFrame>
      </div>
    </Section>
  );
}
