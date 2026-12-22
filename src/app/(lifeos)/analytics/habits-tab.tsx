import Link from "next/link";
import { Activity } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ChartEmpty, ChartFrame } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart, SimpleBarChart } from "@/components/charts/lazy";
import { YearHeatmap } from "@/components/charts/YearHeatmap";
import { DataTable } from "@/components/lifeos/data-table";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import type { AnalyticsPageData, StreakRow } from "@/server/services/analytics";
import type { StreakUnit } from "@/server/services/trackers";
import { formatPercent } from "@/lib/format";
import { NOT_ENOUGH_DATA, fmtNum } from "./shared";

const STREAK_SHORT: Record<StreakUnit, string> = { day: "d", week: "w", month: "mo" };

export function HabitsTab({ data }: { data: AnalyticsPageData }) {
  const { range, habits } = data;
  if (!habits) return null;
  const { activityHeatmap, trackers, streaks, badminton, screenTime } = habits;
  const hasActivityData = activityHeatmap.data.length > 0;
  const hasTrackerData = trackers.some(
    (tracker) => tracker.total > 0 || tracker.activeDays > 0,
  );
  const hasStreakData = streaks.some((row) => row.current > 0 || row.best > 0);
  const hasBadmintonData = Boolean(badminton && badminton.totalMatches > 0);
  const hasScreenTimeData =
    screenTime.daysLogged > 0 || screenTime.trackers.some((tracker) => tracker.daysLogged > 0);
  const hasAnyHabitsData =
    hasActivityData || hasTrackerData || hasStreakData || hasBadmintonData || hasScreenTimeData;

  if (!hasAnyHabitsData) {
    return (
      <EmptyState
        icon={Activity}
        title={`No activity logged in ${range.label} yet.`}
        action={
          <Link
            href="/daily"
            className="text-[13px] font-medium text-accent-text hover:underline"
          >
            Open Today
          </Link>
        }
      />
    );
  }

  return (
    <div>
      {hasActivityData ? (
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
              message={NOT_ENOUGH_DATA}
              action={
                <Link href="/daily" className="text-[13px] font-medium text-accent-text hover:underline">
                  Open Today
                </Link>
              }
            />
          )}
        </ChartFrame>
      </Section>
      ) : null}

      {trackers.length > 0 ? (
      <Section title="Habits & hobbies" description={`Per-tracker totals for ${range.label}.`}>
        {trackers.length === 0 ? (
          <ChartEmpty
            message="No trackers yet. Add a hobby or habit to see it here."
            action={
              <Link href="/hobbies" className="text-[13px] font-medium text-accent-text hover:underline">
                Open hobbies
              </Link>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-x-5 gap-y-6 @min-[520px]:grid-cols-2 @min-[900px]:grid-cols-3 @min-[1200px]:grid-cols-4">
            {trackers.map((tracker) => {
              const takeaway =
                tracker.total > 0
                  ? `${tracker.activeDays} active ${
                      tracker.activeDays === 1 ? "day" : "days"
                    }${
                      tracker.completionPct != null
                        ? tracker.direction === "at_most"
                          ? ` · ${formatPercent(tracker.completionPct)} within limit`
                          : ` · ${formatPercent(tracker.completionPct)} of target`
                        : ""
                    }`
                  : `No entries in ${range.label}.`;
              return (
                <ChartFrame key={tracker.id} title={tracker.name} takeaway={takeaway}>
                  {tracker.total > 0 ? (
                    <>
                      <StatTile
                        className="mb-3"
                        label="Total"
                        value={
                          <>
                            {fmtNum(tracker.total, 1)}
                            {tracker.unit ? (
                              <span className="ml-1 text-[12px] font-normal text-text-muted">
                                {tracker.unit}
                              </span>
                            ) : null}
                          </>
                        }
                      />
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
                      message={NOT_ENOUGH_DATA}
                      minHeight={72}
                      action={
                        <Link
                          href="/hobbies"
                          className="text-[13px] font-medium text-accent-text hover:underline"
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
      ) : null}

      {hasScreenTimeData ? (
      <Section
        title="Screen time"
        description={`Daily and weekly limits for ${range.label}.`}
      >
        {screenTime.trackers.length === 0 ? (
          <ChartEmpty
            message="No screen-time trackers yet. Add them from Hobbies to track limits here."
            action={
              <Link href="/hobbies" className="text-[13px] font-medium text-accent-text hover:underline">
                Open hobbies
              </Link>
            }
          />
        ) : (
          <div className="space-y-6">
            <p className="text-[12px] text-text-muted">
              {screenTime.daysLogged > 0
                ? `${screenTime.daysWithinLimit} of ${screenTime.daysLogged} logged ${
                    screenTime.daysLogged === 1 ? "day" : "days"
                  } stayed within every limit.`
                : `No screen time logged in ${range.label}.`}
            </p>
            <div className="grid grid-cols-1 gap-x-8 gap-y-8 @min-[900px]:grid-cols-2">
              {screenTime.trackers.map((tracker) => {
                const unitSuffix = tracker.unit ? ` ${tracker.unit}` : "";
                const limitText =
                  tracker.limit != null
                    ? `Daily limit ${fmtNum(tracker.limit, 1)}${unitSuffix} · weekly ${fmtNum(tracker.limit * 7, 1)}${unitSuffix}`
                    : "No limit set";
                return (
                  <ChartFrame
                    key={tracker.id}
                    title={tracker.name}
                    takeaway={
                      tracker.daysLogged > 0
                        ? `${tracker.daysWithinLimit} of ${tracker.daysLogged} logged ${
                            tracker.daysLogged === 1 ? "day" : "days"
                          } within limit · ${limitText}`
                        : `No entries in ${range.label}.`
                    }
                  >
                    {tracker.daysLogged > 0 ? (
                      <>
                        <div className="mb-3 grid grid-cols-2 gap-4">
                          <StatTile
                            compact
                            label="Days within limit"
                            value={
                              tracker.limit != null
                                ? `${tracker.daysWithinLimit} / ${tracker.daysLogged}`
                                : `${tracker.daysLogged} logged`
                            }
                            hint={
                              tracker.limit != null
                                ? `${fmtNum(tracker.limit, 1)}${unitSuffix} max per day`
                                : "No limit set"
                            }
                          />
                          <StatTile
                            compact
                            label="Total"
                            value={
                              <>
                                {fmtNum(tracker.total, 1)}
                                {tracker.unit ? (
                                  <span className="ml-1 text-[12px] font-normal text-text-muted">
                                    {tracker.unit}
                                  </span>
                                ) : null}
                              </>
                            }
                            hint={`In ${range.label}`}
                          />
                        </div>
                        <SimpleBarChart
                          data={tracker.points.map((point) => ({
                            label: point.label,
                            full: point.full,
                            value: point.value,
                          }))}
                          color={tracker.color}
                          format={tracker.kind === "duration" ? "minutes" : "number"}
                          unit={tracker.kind === "duration" ? undefined : tracker.unit}
                          height={140}
                          showYAxis={false}
                          xTickGap={28}
                          maxBarSize={14}
                          ariaLabel={`${tracker.name} screen time by ${range.bucket}`}
                          summary={`${tracker.name}: ${fmtNum(tracker.total, 1)}${unitSuffix} across ${tracker.daysLogged} logged ${tracker.daysLogged === 1 ? "day" : "days"}, ${tracker.daysWithinLimit} within limit.`}
                        />
                      </>
                    ) : (
                      <ChartEmpty
                        message={NOT_ENOUGH_DATA}
                        minHeight={72}
                        action={
                          <Link
                            href="/hobbies"
                            className="text-[13px] font-medium text-accent-text hover:underline"
                          >
                            Log screen time
                          </Link>
                        }
                      />
                    )}
                  </ChartFrame>
                );
              })}
            </div>
          </div>
        )}
      </Section>
      ) : null}

      {hasStreakData ? (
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
                    <ProgressBar
                      value={row.completionPct}
                      max={100}
                      hideLabel
                      size="thin"
                      label={`${row.name} completion`}
                      color={row.color}
                      className="w-10 shrink-0 sm:w-14"
                    />
                    <span className="w-[34px] text-right tabular-nums text-text">
                      {formatPercent(row.completionPct)}
                    </span>
                  </span>
                ) : (
                  <span className="text-text-muted">No target</span>
                ),
            },
          ]}
        />
      </Section>
      ) : null}

      {hasBadmintonData ? (
      <Section title="Badminton" description="Win rate from logged matches.">
        <ChartFrame
          title="Win rate trend"
          takeaway={
            badminton
              ? badminton.totalMatches > 0 && badminton.winRate != null
                ? `${formatPercent(badminton.winRate)} win rate across ${badminton.totalWon} of ${badminton.totalMatches} matches in ${range.label}.`
                : `No badminton matches logged in ${range.label}.`
              : "No Badminton tracker found yet."
          }
        >
          {badminton && badminton.points.filter((point) => point.winRate != null).length >= 2 ? (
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
              message={NOT_ENOUGH_DATA}
              action={
                <Link
                  href="/hobbies"
                  className="text-[13px] font-medium text-accent-text hover:underline"
                >
                  Open hobbies
                </Link>
              }
            />
          )}
        </ChartFrame>
      </Section>
      ) : null}
    </div>
  );
}
