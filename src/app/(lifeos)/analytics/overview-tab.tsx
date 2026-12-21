import type * as React from "react";
import Link from "next/link";
import { ArrowRight, Lightbulb, Target } from "lucide-react";
import { ChartEmpty, ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart, SimpleBarChart } from "@/components/charts/lazy";
import { Sparkline } from "@/components/charts/sparkline";
import { YearHeatmap } from "@/components/charts/YearHeatmap";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import type { AnalyticsPageData } from "@/server/services/analytics";
import type { StreakUnit } from "@/server/services/trackers";
import { ResponsiveMoney } from "@/components/finance/money-value";
import { formatPercent } from "@/lib/format";
import { GoalsView } from "./goals-view";
import type { QueryState } from "./query";
import { NOT_ENOUGH_DATA, deltaText, fmtHours, fmtNum, rollingAverage } from "./shared";

const STREAK_SHORT: Record<StreakUnit, string> = { day: "d", week: "w", month: "mo" };

const NUMERIC_TOKEN =
  /(₹[\d,]+(?:\.\d+)?(?:\s?(?:L|Cr|k))?|\b\d+(?:\.\d+)?(?:%|st|nd|rd|th)?(?:\s?(?:XP|kg|h|days?|pts|pp))?)/g;

function emphasiseNumbers(text: string): React.ReactNode[] {
  return text.split(NUMERIC_TOKEN).map((part, index) =>
    index % 2 === 1 ? (
      <span key={index} className="font-semibold tabular-nums text-text">
        {part}
      </span>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

export function OverviewTab({ data, query }: { data: AnalyticsPageData; query: QueryState }) {
  const { range, overview, goals, activityHeatmap, mood } = data;
  if (!overview || !goals || !activityHeatmap || !mood) return null;
  const { year, tiles, insights, tasksSeries } = overview;
  const prev = range.previousShort;
  const compare = range.compare;
  const yearColor =
    year.status === "ahead"
      ? "var(--success)"
      : year.status === "behind"
        ? "var(--warning)"
        : "var(--accent)";

  const tasksDelta = deltaText(tiles.tasks.current, tiles.tasks.previous, {
    kind: "count",
    compare,
    previousShort: prev,
  });
  const winsDelta = deltaText(tiles.wins.current, tiles.wins.previous, {
    kind: "count",
    compare,
    previousShort: prev,
  });
  const gymDelta = deltaText(tiles.gym.current, tiles.gym.previous, {
    kind: "count",
    compare,
    previousShort: prev,
  });
  const studyDelta = deltaText(tiles.study.current, tiles.study.previous, {
    kind: "hours",
    compare,
    previousShort: prev,
  });
  const levelDelta = deltaText(tiles.level.xpCurrent, tiles.level.xpPrevious, {
    kind: "xp",
    compare,
    previousShort: prev,
  });
  const gymLevelDelta = deltaText(tiles.gymLevel.xpCurrent, tiles.gymLevel.xpPrevious, {
    kind: "xp",
    compare,
    previousShort: prev,
  });
  const netDelta = deltaText(tiles.finance.netPaise, tiles.finance.previousNetPaise, {
    kind: "inr",
    compare,
    previousShort: prev,
  });

  const showLevelTile = tiles.level.totalXp > 0 || tiles.level.xpCurrent > 0;
  const showGymLevelTile = tiles.gymLevel.totalXp > 0 || tiles.gymLevel.xpCurrent > 0;
  const showTasksTile = tiles.tasks.current > 0 || tiles.tasks.previous > 0;
  const showWinsTile = tiles.wins.current > 0 || tiles.wins.previous > 0;
  const showGymTile = tiles.gym.current > 0 || tiles.gym.previous > 0;
  const showStudyTile = tiles.study.current > 0 || tiles.study.previous > 0;
  const showNetTile =
    tiles.finance.netPaise !== 0 ||
    tiles.finance.previousNetPaise !== 0 ||
    tiles.finance.incomePaise !== 0 ||
    tiles.finance.expensePaise !== 0;
  const showStreaksTile = tiles.streaks.activeCount > 0 || tiles.streaks.activeDays > 0;

  const bestTaskBucket = tasksSeries.reduce(
    (best, point) => (point.count > best.count ? point : best),
    tasksSeries[0] ?? { label: "", full: "", count: 0 },
  );
  const hasTasks = tasksSeries.some((point) => point.count > 0);
  const tasksTakeaway = hasTasks
    ? `${fmtNum(tiles.tasks.current)} tasks completed in ${range.label} — peak in ${bestTaskBucket.label}.`
    : `No tasks completed in ${range.label} yet.`;

  const moodPoints = mood.trend.points;
  const hasMood = moodPoints.length > 0;
  const moodAvg = rollingAverage(
    moodPoints.map((point) => point.mood),
    7,
  );
  const energyAvg = rollingAverage(
    moodPoints.map((point) => point.energy),
    7,
  );
  const hasAnyActivity =
    tiles.level.totalXp > 0 ||
    tiles.tasks.current > 0 ||
    tiles.wins.current > 0 ||
    tiles.gym.current > 0 ||
    tiles.study.current > 0 ||
    tiles.finance.netPaise !== 0 ||
    tiles.streaks.activeCount > 0 ||
    goals.totals.total > 0 ||
    goals.areas.length > 0 ||
    goals.radar.some((area) => area.score > 0) ||
    goals.atRisk.length > 0 ||
    activityHeatmap.data.length > 0 ||
    hasMood ||
    insights.length > 0;

  const moodTakeaway =
    mood.trend.avgMood != null
      ? `${mood.trend.bucket === "day" ? "Daily" : "Weekly"} averages: mood ${mood.trend.avgMood}/5, energy ${
          mood.trend.avgEnergy != null ? `${mood.trend.avgEnergy}/5` : "—"
        } across ${mood.trend.entries} ${mood.trend.entries === 1 ? "entry" : "entries"}.`
      : `No mood or energy entries in ${range.label}.`;

  return (
    <div>
      <div className="mb-8 md:mb-12">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 className="text-[13px] font-medium text-text">{year.year} in progress</h2>
          <p className="text-[12px] tabular-nums text-text-muted">
            Day {year.day} of {year.days} · {year.goalCount} yearly{" "}
            {year.goalCount === 1 ? "goal" : "goals"}
            {year.goalCount > 0 ? ` · ${year.completedCount} completed` : ""}
          </p>
        </div>
        <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
              <span>Year elapsed</span>
              <span className="tabular-nums text-text">{formatPercent(year.percent)}</span>
            </div>
            <ProgressBar
              value={year.percent}
              max={100}
              hideLabel
              label={`${year.year} elapsed`}
              color="var(--text-muted)"
            />
          </div>
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
              <span>Yearly goals achieved</span>
              <span className="tabular-nums text-text">
                {year.goalCount > 0 ? formatPercent(year.goalsPct) : "No goals yet"}
              </span>
            </div>
            <ProgressBar
              value={year.goalsPct}
              max={100}
              hideLabel
              label={`${year.year} yearly goals achieved`}
              color={yearColor}
            />
          </div>
        </div>
        <p className="mt-3 max-w-[760px] text-[13px] leading-relaxed text-text-muted">
          {year.sentence}
          {year.status === "noGoals" ? (
            <>
              {" "}
              <Link href="/goals" className="text-accent-text underline underline-offset-2 hover:text-accent-hover">
                Set yearly goals
              </Link>
            </>
          ) : null}
        </p>
      </div>

      {!hasAnyActivity ? (
        <EmptyState
          icon={Target}
          title={`Nothing logged in ${year.year} yet.`}
          action={
            <Link
              href="/daily"
              className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline"
            >
              Open Today
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          }
        />
      ) : (
        <>
          <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4 md:mb-12">
            {showLevelTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Overall level"
                value={`Lv ${tiles.level.level} · ${tiles.level.rank}`}
                delta={levelDelta.text}
                deltaTone={levelDelta.tone}
                hint={`All modules · ${fmtNum(tiles.level.totalXp)} XP total`}
                sparkline={<Sparkline values={tiles.level.xpSpark} color={entityColors.xp} />}
              />
            ) : null}
            {showGymLevelTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Gym level"
                value={`Lv ${tiles.gymLevel.level} · ${tiles.gymLevel.rank}`}
                delta={gymLevelDelta.text}
                deltaTone={gymLevelDelta.tone}
                hint={`Hunter · ${fmtNum(tiles.gymLevel.totalXp)} XP total`}
                sparkline={
                  <Sparkline values={tiles.gymLevel.xpSpark} color={entityColors.sessions} />
                }
              />
            ) : null}
            {showStreaksTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Active streaks"
                value={`${tiles.streaks.activeCount} active`}
                delta={
                  tiles.streaks.bestCurrent > 0
                    ? `Longest ${tiles.streaks.bestCurrent}${STREAK_SHORT[tiles.streaks.bestUnit]}${tiles.streaks.bestName ? ` · ${tiles.streaks.bestName}` : ""}`
                    : "No active streak"
                }
                deltaTone="muted"
                hint={`${tiles.streaks.activeDays} active ${tiles.streaks.activeDays === 1 ? "day" : "days"} · ${tiles.streaks.totalTrackers} ${tiles.streaks.totalTrackers === 1 ? "tracker" : "trackers"}`}
                sparkline={<Sparkline values={tiles.streaks.spark} color={entityColors.hobbies} />}
              />
            ) : null}
            {showTasksTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Tasks done"
                value={fmtNum(tiles.tasks.current)}
                delta={tasksDelta.text}
                deltaTone={tasksDelta.tone}
                hint={
                  compare && tiles.tasks.previous > 0
                    ? `${fmtNum(tiles.tasks.previous)} in ${prev}`
                    : `${range.label}`
                }
                sparkline={<Sparkline values={tiles.tasks.spark} color={entityColors.tasks} />}
              />
            ) : null}
            {showWinsTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Wins"
                value={fmtNum(tiles.wins.current)}
                delta={winsDelta.text}
                deltaTone={winsDelta.tone}
                hint={
                  compare && tiles.wins.previous > 0
                    ? `${fmtNum(tiles.wins.previous)} in ${prev}`
                    : `${range.label}`
                }
                sparkline={<Sparkline values={tiles.wins.spark} color={entityColors.wins} />}
              />
            ) : null}
            {showGymTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Gym sessions"
                value={fmtNum(tiles.gym.current)}
                delta={gymDelta.text}
                deltaTone={gymDelta.tone}
                hint={
                  compare && tiles.gym.previous > 0
                    ? `${fmtNum(tiles.gym.previous)} in ${prev}`
                    : `${range.label}`
                }
                sparkline={<Sparkline values={tiles.gym.spark} color={entityColors.gym} />}
              />
            ) : null}
            {showStudyTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Study time"
                value={fmtHours(tiles.study.current)}
                delta={studyDelta.text}
                deltaTone={studyDelta.tone}
                hint={
                  compare && tiles.study.previous > 0
                    ? `${fmtHours(tiles.study.previous)} in ${prev}`
                    : `${range.label}`
                }
                sparkline={<Sparkline values={tiles.study.spark} color={entityColors.study} />}
              />
            ) : null}
            {showNetTile ? (
              <StatTile
                className="h-full [&>div:last-child]:mt-auto"
                label="Net saved"
                value={<ResponsiveMoney paise={tiles.finance.netPaise} />}
                delta={netDelta.text}
                deltaTone={netDelta.tone}
                hint={
                  tiles.finance.savingsRate != null
                    ? `${formatPercent(tiles.finance.savingsRate)} of income saved`
                    : "No income logged"
                }
                sparkline={
                  <Sparkline values={tiles.finance.sparkNet} color={entityColors.netSaved} />
                }
              />
            ) : null}
          </div>

          <div className="mb-8 border-l-2 border-accent pl-4 md:mb-12">
            <div className="mb-2 flex items-center gap-2 text-[12px] font-medium text-text-muted">
              <Lightbulb className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Insights
            </div>
            {insights.length > 0 ? (
              <ul className="space-y-2">
                {insights.map((insight) => (
                  <li key={insight} className="text-[14px] leading-relaxed text-text">
                    {emphasiseNumbers(insight)}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-[13px] text-text-muted">
                Log a few tasks, workouts or expenses and plain-English insights will appear here.
              </p>
            )}
          </div>

          <GoalsView goals={goals} range={range} query={query} showTabLink />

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
                    <Link
                      href="/daily"
                      className="inline-flex items-center gap-1.5 text-[13px] font-medium text-accent-text hover:underline"
                    >
                      Open Today
                      <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    </Link>
                  }
                />
              )}
            </ChartFrame>
          </Section>

          <Section title="Momentum" description="Tasks done and how the days felt.">
            <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
              <ChartFrame title="Tasks completed" takeaway={tasksTakeaway}>
                {hasTasks ? (
                  <SimpleBarChart
                    data={tasksSeries.map((point) => ({
                      label: point.label,
                      full: point.full,
                      value: point.count,
                    }))}
                    color={entityColors.tasks}
                    format="number"
                    height={220}
                  />
                ) : (
                  <ChartEmpty
                    message={NOT_ENOUGH_DATA}
                    action={
                      <Link
                        href="/tasks"
                        className="text-[13px] font-medium text-accent-text hover:underline"
                      >
                        Open tasks
                      </Link>
                    }
                  />
                )}
              </ChartFrame>

              <ChartFrame title="Mood and energy" takeaway={moodTakeaway}>
                {hasMood && mood.trend.entries >= 2 ? (
                  <>
                    <ChartLegend
                      items={[
                        { label: "Mood · 7-point avg", color: entityColors.mood },
                        { label: "Energy · 7-point avg", color: entityColors.energy },
                      ]}
                    />
                    <LineTrendChart
                      data={moodPoints.map((point, index) => ({
                        label: point.label,
                        full: point.full,
                        mood: moodAvg[index],
                        energy: energyAvg[index],
                      }))}
                      series={[
                        { key: "mood", name: "Mood · 7-point avg", color: entityColors.mood },
                        { key: "energy", name: "Energy · 7-point avg", color: entityColors.energy },
                      ]}
                      format="decimal"
                      yDomain={[1, 5]}
                      yTicks={[1, 2, 3, 4, 5]}
                      height={220}
                    />
                  </>
                ) : (
                  <ChartEmpty
                    message={NOT_ENOUGH_DATA}
                    action={
                      <Link
                        href="/daily"
                        className="text-[13px] font-medium text-accent-text hover:underline"
                      >
                        Log today
                      </Link>
                    }
                  />
                )}
              </ChartFrame>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
