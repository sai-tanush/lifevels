import Link from "next/link";
import { ChartEmpty, ChartFrame } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart } from "@/components/charts/line-trend-chart";
import { SimpleBarChart } from "@/components/charts/bar-chart";
import { YearHeatmap } from "@/components/charts/YearHeatmap";
import { DataTable } from "@/components/lifeos/data-table";
import { Section } from "@/components/lifeos/section";
import type { AnalyticsPageData, StreakRow } from "@/server/services/analytics";
import type { StreakUnit } from "@/server/services/trackers";
import { fmtNum } from "./shared";

const STREAK_SHORT: Record<StreakUnit, string> = { day: "d", week: "w", month: "mo" };

export function HabitsTab({ data }: { data: AnalyticsPageData }) {
  const { range, habits } = data;
  if (!habits) return null;
  const { activityHeatmap, trackers, streaks, badminton } = habits;

  return (
    <div>
      <Section title="Activity" description="Everything you logged this year.">
        <ChartFrame
          title={`${activityHeatmap.year} activity heatmap`}
          takeaway={
            activityHeatmap.data.length > 0
              ? `Active on ${activityHeatmap.activeDays} days · ${fmtNum(activityHeatmap.totalEvents)} events logged.`
              : `No activity logged in ${activityHeatmap.year} yet.`
          }
        >
          {activityHeatmap.data.length > 0 ? (
            <YearHeatmap
              data={activityHeatmap.data}
              year={activityHeatmap.year}
              color={entityColors.activity}
              unit="events"
            />
          ) : (
            <ChartEmpty
              message={`Nothing logged in ${activityHeatmap.year} yet.`}
              action={
                <Link href="/daily" className="text-[13px] font-medium text-accent hover:underline">
                  Open Today
                </Link>
              }
            />
          )}
        </ChartFrame>
      </Section>

      <Section title="Habits & hobbies" description={`Per-tracker totals for ${range.label}.`}>
        {trackers.length === 0 ? (
          <ChartEmpty
            message="No trackers yet. Add a hobby or habit to see it here."
            action={
              <Link href="/hobbies" className="text-[13px] font-medium text-accent hover:underline">
                Open hobbies
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-x-5 gap-y-6 @min-[800px]:grid-cols-4 @min-[800px]:gap-x-6">
            {trackers.map((tracker) => {
              const takeaway =
                tracker.total > 0
                  ? `${tracker.activeDays} active ${
                      tracker.activeDays === 1 ? "day" : "days"
                    }${tracker.completionPct != null ? ` · ${tracker.completionPct}% of target` : ""}`
                  : `No entries in ${range.label}.`;
              return (
                <ChartFrame key={tracker.id} title={tracker.name} takeaway={takeaway}>
                  {tracker.total > 0 ? (
                    <>
                      <p className="mb-1 flex items-baseline gap-1.5">
                        <span className="text-[22px] font-semibold leading-tight tracking-[-0.01em] tabular-nums text-text">
                          {fmtNum(tracker.total, 1)}
                        </span>
                        {tracker.unit ? (
                          <span className="text-[12px] text-text-muted">{tracker.unit}</span>
                        ) : null}
                      </p>
                      <SimpleBarChart
                        data={tracker.points.map((point) => ({
                          label: point.label,
                          full: point.full,
                          value: point.value,
                        }))}
                        color={tracker.color}
                        format={tracker.kind === "duration" ? "minutes" : "number"}
                        unit={tracker.kind === "duration" ? undefined : tracker.unit}
                        height={120}
                        showYAxis={false}
                        xTickGap={28}
                        maxBarSize={12}
                      />
                    </>
                  ) : (
                    <ChartEmpty
                      message={`Nothing logged in ${range.label}.`}
                      minHeight={148}
                      action={
                        <Link
                          href="/hobbies"
                          className="text-[13px] font-medium text-accent hover:underline"
                        >
                          Log
                        </Link>
                      }
                    />
                  )}
                </ChartFrame>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Streaks" description="Current and best runs that hit target.">
        <DataTable<StreakRow>
          ariaLabel="Tracker streaks"
          rows={streaks}
          getRowKey={(row) => row.trackerId}
          emptyLabel="Add a tracker to start building streaks."
          columns={[
            {
              key: "tracker",
              header: "Tracker",
              render: (row) => (
                <span className="flex min-w-0 items-center gap-2">
                  <span
                    className="h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: row.color }}
                    aria-hidden="true"
                  />
                  <span className="truncate text-text">{row.name}</span>
                </span>
              ),
            },
            {
              key: "current",
              header: "Current",
              align: "right",
              render: (row) => (
                <span
                  className={
                    row.current > 0
                      ? "font-medium tabular-nums text-text"
                      : "tabular-nums text-text-muted"
                  }
                >
                  {`${row.current}${STREAK_SHORT[row.unit]}`}
                </span>
              ),
            },
            {
              key: "best",
              header: "Best",
              align: "right",
              render: (row) =>
                row.best > 0 ? (
                  `${row.best}${STREAK_SHORT[row.unit]}`
                ) : (
                  <span className="text-text-muted">{`0${STREAK_SHORT[row.unit]}`}</span>
                ),
            },
            {
              key: "completion",
              header: "Completion",
              align: "right",
              render: (row) =>
                row.completionPct != null ? (
                  <span className="inline-flex items-center justify-end gap-2">
                    <span
                      className="h-1 w-10 shrink-0 overflow-hidden rounded-[2px] bg-bg-muted sm:w-14"
                      aria-hidden="true"
                    >
                      <span
                        className="block h-full rounded-[2px]"
                        style={{
                          width: `${Math.max(0, Math.min(100, row.completionPct))}%`,
                          backgroundColor: row.color,
                        }}
                      />
                    </span>
                    <span className="w-[34px] text-right tabular-nums text-text">
                      {row.completionPct}%
                    </span>
                  </span>
                ) : (
                  <span className="text-text-muted">No target</span>
                ),
            },
          ]}
        />
      </Section>

      <Section title="Badminton" description="Win rate from logged matches.">
        <ChartFrame
          title="Win rate trend"
          takeaway={
            badminton
              ? badminton.totalMatches > 0
                ? `${badminton.winRate}% win rate across ${badminton.totalWon} of ${badminton.totalMatches} matches in ${range.label}.`
                : `No badminton matches logged in ${range.label}.`
              : "No Badminton tracker found yet."
          }
        >
          {badminton && badminton.points.length > 0 ? (
            <LineTrendChart
              data={badminton.points.map((point) => ({
                label: point.label,
                full: point.full,
                winRate: point.winRate,
              }))}
              series={[{ key: "winRate", name: "Win rate", color: entityColors.badminton }]}
              format="percent"
              yDomain={[0, 100]}
              yTicks={[0, 25, 50, 75, 100]}
              height={220}
            />
          ) : (
            <ChartEmpty
              message={
                badminton
                  ? `Log matches played and won to see the win-rate trend.`
                  : `Add a Badminton tracker from Hobbies to see match win rate.`
              }
              action={
                <Link
                  href="/hobbies"
                  className="text-[13px] font-medium text-accent hover:underline"
                >
                  Open hobbies
                </Link>
              }
            />
          )}
        </ChartFrame>
      </Section>
    </div>
  );
}
