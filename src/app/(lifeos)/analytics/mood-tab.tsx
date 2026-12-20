import Link from "next/link";
import { ChartEmpty, ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart } from "@/components/charts/line-trend-chart";
import { SimpleBarChart } from "@/components/charts/bar-chart";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { formatDate } from "@/lib/dates";
import type { AnalyticsPageData } from "@/server/services/analytics";
import { fmtNum } from "./shared";

export function MoodTab({ data }: { data: AnalyticsPageData }) {
  const { range, mood } = data;
  if (!mood) return null;
  const { trend, bestDay, worstDay, weekdays, hints } = mood;
  const hasTrend = trend.points.length > 0;
  const trendTakeaway =
    trend.avgMood != null
      ? `${trend.bucket === "day" ? "Daily" : "Weekly"} averages across ${trend.entries} ${trend.entries === 1 ? "entry" : "entries"}: mood ${trend.avgMood}/5${
          trend.avgEnergy != null ? `, energy ${trend.avgEnergy}/5` : ""
        }.`
      : `No mood or energy entries in ${range.label}.`;

  const weekdayPoints = weekdays
    .filter((day) => day.avgMood != null && day.entries > 0)
    .map((day) => ({
      label: day.day,
      full: `${day.day} · ${day.avgMood?.toFixed(1)}/5 average across ${day.entries} ${day.entries === 1 ? "entry" : "entries"}`,
      value: day.avgMood ?? 0,
    }));
  const bestWeekday = [...weekdays]
    .filter((day) => day.avgMood != null && day.entries > 0)
    .sort((a, b) => (b.avgMood ?? 0) - (a.avgMood ?? 0))[0];
  const weekdayTakeaway = bestWeekday
    ? `Mood peaks on ${bestWeekday.day}s at ${bestWeekday.avgMood?.toFixed(1)}/5 on average.`
    : `Log mood to see which weekdays feel best.`;

  return (
    <div className="space-y-8">
      {bestDay && worstDay ? (
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-4">
          <StatTile
            label="Best mood day"
            value={`${bestDay.mood}/5`}
            hint={formatDate(bestDay.date)}
          />
          <StatTile
            label="Lowest mood day"
            value={`${worstDay.mood}/5`}
            hint={formatDate(worstDay.date)}
          />
          <StatTile
            label="Average mood"
            value={trend.avgMood != null ? `${fmtNum(trend.avgMood, 1)}/5` : "—"}
            hint={`${trend.entries} entries in ${range.label}`}
          />
          <StatTile
            label="Average energy"
            value={trend.avgEnergy != null ? `${fmtNum(trend.avgEnergy, 1)}/5` : "—"}
            hint={`${trend.entries} entries in ${range.label}`}
          />
        </div>
      ) : null}

      <Section
        title="Mood & energy"
        description="Ratings are 1–5. Points are weekly averages (daily for a single week)."
      >
        <ChartFrame title="Mood and energy trend" takeaway={trendTakeaway}>
          {hasTrend ? (
            <>
              <ChartLegend
                items={[
                  { label: "Mood", color: entityColors.mood },
                  { label: "Energy", color: entityColors.energy },
                ]}
              />
              <LineTrendChart
                data={trend.points.map((point) => ({
                  label: point.label,
                  full: point.full,
                  mood: point.mood,
                  energy: point.energy,
                }))}
                series={[
                  { key: "mood", name: "Mood", color: entityColors.mood },
                  { key: "energy", name: "Energy", color: entityColors.energy },
                ]}
                format="decimal"
                yDomain={[1, 5]}
                yTicks={[1, 2, 3, 4, 5]}
                height={260}
              />
            </>
          ) : (
            <ChartEmpty
              message={`No mood or energy entries in ${range.label}.`}
              action={
                <Link href="/daily" className="text-[13px] font-medium text-accent hover:underline">
                  Log today
                </Link>
              }
            />
          )}
        </ChartFrame>
      </Section>

      <Section
        title="Patterns"
        description="Simple correlations from the days you logged mood."
      >
        {hints.length > 0 ? (
          <ul className="space-y-2">
            {hints.map((hint) => (
              <li key={hint} className="flex items-start gap-2.5 text-[13.5px] leading-snug text-text">
                <span
                  className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                  aria-hidden="true"
                />
                <span>{hint}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-[13px] text-text-muted">
            Log mood alongside sleep and workouts to surface patterns here.
          </p>
        )}
        <div className="mt-8">
          <ChartFrame title="Mood by weekday" takeaway={weekdayTakeaway}>
            {weekdayPoints.length > 0 ? (
              <SimpleBarChart
                data={weekdayPoints}
                color={entityColors.mood}
                format="decimal"
                height={210}
                yWidth={32}
              />
            ) : (
              <ChartEmpty
                message={`No mood entries in ${range.label}.`}
                action={
                  <Link href="/daily" className="text-[13px] font-medium text-accent hover:underline">
                    Log today
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
      </Section>
    </div>
  );
}
