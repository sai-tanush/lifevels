import Link from "next/link";
import { BookOpen } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ChartEmpty, ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { StackedAreaChart } from "@/components/charts/lazy";
import { TimelineList } from "@/components/charts/timeline";
import { YearHeatmap } from "@/components/charts/YearHeatmap";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import type { AnalyticsPageData } from "@/server/services/analytics";
import { NOT_ENOUGH_DATA, capitalize, fmtHours, fmtNum } from "./shared";

export function LearningTab({ data }: { data: AnalyticsPageData }) {
  const { range, learning } = data;
  if (!learning) return null;
  const { weekly, heatmap, finished } = learning;
  const hasAnyLearning =
    learning.totalMinutes > 0 ||
    learning.finishedCount > 0 ||
    finished.length > 0 ||
    weekly.points.some((point) =>
      weekly.fields.some((field) => Number(point[field.key] ?? 0) > 0),
    ) ||
    heatmap.data.length > 0;
  if (!hasAnyLearning) {
    return (
      <EmptyState
        icon={BookOpen}
        title={`No study sessions logged in ${range.label} yet.`}
        action={
          <Link href="/learning" className="text-[13px] font-medium text-accent-text hover:underline">
            Open learning
          </Link>
        }
      />
    );
  }
  const fieldTotals = new Map<string, number>();
  for (const point of weekly.points) {
    for (const field of weekly.fields) {
      const value = Number(point[field.key] ?? 0);
      if (!(value > 0)) continue;
      fieldTotals.set(field.key, (fieldTotals.get(field.key) ?? 0) + value);
    }
  }
  const sortedFields = [...fieldTotals.entries()].sort((a, b) => b[1] - a[1]);
  const topFieldKey = sortedFields[0]?.[0];
  const topField = weekly.fields.find((field) => field.key === topFieldKey);
  const activeBuckets = weekly.points.filter((point) =>
    weekly.fields.some((field) => Number(point[field.key] ?? 0) > 0),
  ).length;
  const hasWeeklyTrend = activeBuckets >= 2;
  const weeklyTakeaway =
    activeBuckets > 0 && topField && sortedFields[0]
      ? `${fmtHours(learning.totalMinutes)} in ${range.label} — ${topField.name} leads with ${fmtHours(sortedFields[0][1] * 60)}.`
      : `No study sessions in ${range.label}.`;

  const heatTotalMinutes = heatmap.data.reduce((sum, point) => sum + point.value, 0);
  const useHeatMinutes = heatTotalMinutes < 60;
  const heatHours = heatmap.data.map((point) => ({
    date: point.date,
    value: useHeatMinutes ? point.value : Math.round((point.value / 60) * 100) / 100,
  }));
  const avgMinutes = range.days > 0 ? learning.totalMinutes / range.days : 0;

  const hasStudySection = activeBuckets > 0 || finished.length > 0;
  const hasConsistency = heatHours.length > 0;
  return (
    <div>
      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 md:mb-12">
        <StatTile
          label="Study time"
          value={fmtHours(learning.totalMinutes)}
          hint={`${learning.activeDays} active ${learning.activeDays === 1 ? "day" : "days"} in ${range.label}`}
        />
        <StatTile
          label="Items finished"
          value={fmtNum(learning.finishedCount)}
          hint={`Completed in ${range.label}`}
        />
        <StatTile
          label="Average per day"
          value={avgMinutes > 0 ? fmtHours(avgMinutes) : "0 h"}
          hint="Across all days in range"
        />
      </div>

      {hasStudySection ? (
      <Section title="Study time" description="Time by field and finished items.">
        <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
          <ChartFrame title="Study time by field" takeaway={weeklyTakeaway}>
            {hasWeeklyTrend ? (
              <>
                <ChartLegend
                  items={weekly.fields.map((field) => ({ label: field.name, color: field.color }))}
                />
                <StackedAreaChart
                  data={weekly.points}
                  series={weekly.fields}
                  format="hours"
                  height={260}
                />
              </>
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/learning"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Log a session
                  </Link>
                }
              />
            )}
          </ChartFrame>

          <ChartFrame
            title="Items finished"
            takeaway={
              finished.length > 0
                ? `${finished.length} ${finished.length === 1 ? "item" : "items"} finished in ${range.label}.`
                : `No items finished in ${range.label}.`
            }
          >
            {finished.length > 0 ? (
              <TimelineList
                limit={20}
                items={finished.map((item) => ({
                  id: item.id,
                  date: item.date,
                  title: item.title,
                  meta: `${capitalize(item.type)} · ${item.fieldName}`,
                  color: item.fieldColor,
                }))}
              />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/learning"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Open learning
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
      </Section>
      ) : null}

      {hasConsistency ? (
      <Section title="Consistency" description="Daily study across the year.">
        <ChartFrame
          title={`${heatmap.year} study heatmap`}
          takeaway={
            heatHours.length > 0
              ? `${fmtHours(heatTotalMinutes)} across ${heatHours.length} active ${heatHours.length === 1 ? "day" : "days"} in ${heatmap.year}.`
              : `No study sessions logged in ${heatmap.year} yet.`
          }
        >
          {heatHours.length > 0 ? (
            <YearHeatmap
              data={heatHours}
              year={heatmap.year}
              color={entityColors.study}
              unit={useHeatMinutes ? "min" : "h"}
            />
          ) : (
            <ChartEmpty
              message={NOT_ENOUGH_DATA}
              action={
                <Link
                  href="/learning"
                  className="text-[13px] font-medium text-accent-text hover:underline"
                >
                  Open learning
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
