import Link from "next/link";
import { Smile } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ChartEmpty, ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart, SimpleBarChart } from "@/components/charts/lazy";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { formatDate } from "@/lib/dates";
import type { AnalyticsPageData } from "@/server/services/analytics";
import { NOT_ENOUGH_DATA, fmtNum, rollingAverage } from "./shared";

export function MoodTab({ data }: { data: AnalyticsPageData }) {
  const { range, mood } = data;
  if (!mood) return null;
  const { trend, bestDay, worstDay, weekdays, hints } = mood;
  const activeTrendPoints = trend.points.filter(
    (point) => point.mood != null || point.energy != null,
  ).length;
  const hasTrend = trend.entries >= 2 && activeTrendPoints >= 2;
  const moodAvg = rollingAverage(
    trend.points.map((point) => point.mood),
    7,
  );
  const energyAvg = rollingAverage(
    trend.points.map((point) => point.energy),
    7,
  );
  const trendTakeaway =
    trend.avgMood != null
      ? `${trend.bucket === "day" ? "Daily" : "Weekly"} averages across ${trend.entries} ${trend.entries === 1 ? "entry" : "entries"}: mood ${trend.avgMood}/5${
          trend.avgEnergy != null ? `, energy ${trend.avgEnergy}/5` : ""
        } · 7-point rolling average.`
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
  const hasMoodData =
    trend.entries > 0 ||
    activeTrendPoints > 0 ||
    hints.length > 0 ||
    weekdays.some((day) => day.entries > 0);
  const hasMoodSection = trend.entries > 0 || activeTrendPoints > 0;
  const hasWeekdayData = weekdayPoints.length >= 2;
  const hasPatterns = hints.length > 0 || hasWeekdayData;

  if (!hasMoodData) {
    return (
      <EmptyState
        icon={Smile}
        title={`No mood or energy logged in ${range.label} yet.`}
        action={
          <Link
            href="/daily"
            className="text-[13px] font-medium text-accent-text hover:underline"
          >
            Log today
          </Link>
        }
      />
    );
  }

  return (
    <div>
      {bestDay && worstDay && trend.entries >= 2 ? (
        <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4 md:mb-12">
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

      {hasMoodSection ? (
      <Section title="Mood & energy" description="Ratings out of 5.">
        <ChartFrame title="Mood and energy trend" takeaway={trendTakeaway}>
          {hasTrend ? (
            <>
              <ChartLegend
                items={[
                  { label: "Mood · 7-point avg", color: entityColors.mood },
                  { label: "Energy · 7-point avg", color: entityColors.energy },
                ]}
              />
              <LineTrendChart
                data={trend.points.map((point, index) => ({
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
                height={260}
              />
            </>
          ) : (
            <ChartEmpty
              message={NOT_ENOUGH_DATA}
              action={
                <Link href="/daily" className="text-[13px] font-medium text-accent-text hover:underline">
                  Log today
                </Link>
              }
            />
          )}
        </ChartFrame>
      </Section>
      ) : null}

      {hasPatterns ? (
      <Section title="Patterns" description="Patterns from the days you logged mood.">
        {hints.length > 0 ? (
          <ul className="space-y-2">
            {hints.map((hint) => (
              <li
                key={hint}
                className="flex items-start gap-2.5 text-[14px] leading-snug text-text"
              >
                <span
                  className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-accent"
                  aria-hidden="true"
                />
                <span>{hint}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {hasWeekdayData ? (
          <div className={hints.length > 0 ? "mt-8" : undefined}>
            <ChartFrame title="Mood by weekday" takeaway={weekdayTakeaway}>
              <SimpleBarChart
                data={weekdayPoints}
                color={entityColors.mood}
                format="decimal"
                height={210}
                yWidth={28}
                maxBarSize={24}
                showValues
                yDomain={[0, 5]}
                yTicks={[0, 1, 2, 3, 4, 5]}
              />
            </ChartFrame>
          </div>
        ) : null}
      </Section>
      ) : null}
    </div>
  );
}
