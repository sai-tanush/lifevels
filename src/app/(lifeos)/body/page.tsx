import type { Metadata } from "next";
import Link from "next/link";
import { HeartPulse, Plus, Target } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { EmptyState } from "@/components/lifeos/empty-state";
import { BodyCharts } from "@/components/body/BodyCharts";
import { BodyTargetsForm } from "@/components/body/BodyTargetsForm";
import { BodyTracker } from "@/components/body/BodyTracker";
import { formatDelta, formatMetric } from "@/components/body/format";
import {
  BODY_METRIC_FIELDS,
  BODY_METRIC_KEYS,
  type BodyMetricKey,
} from "@/components/body/metrics";
import { formatDate, todayISO } from "@/lib/dates";
import { getBodyOverview } from "@/server/services/body";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Body" };

/** Metrics where a lower reading is an improvement for goal-direction colouring. */
const LOWER_IS_BETTER: ReadonlySet<BodyMetricKey> = new Set(["weight", "bodyFat", "waist"]);

function goalTone(
  metric: BodyMetricKey,
  delta: number | null,
): "positive" | "negative" | "muted" {
  if (delta == null || delta === 0) return "muted";
  const lowerIsBetter = LOWER_IS_BETTER.has(metric);
  return (delta < 0) === lowerIsBetter ? "positive" : "negative";
}

function unitSuffix(unit: string): string {
  if (!unit) return "";
  return unit === "%" ? "%" : ` ${unit}`;
}

export default async function BodyPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const overview = await getBodyOverview(today);
  const { latest, series, weightSeries, targets, history, latestDate, totalEntries } = overview;

  const metricsWithData = BODY_METRIC_KEYS.filter((metric) => latest[metric] != null);
  const hasChartData =
    weightSeries.length > 0 ||
    BODY_METRIC_KEYS.some((metric) => metric !== "weight" && series[metric].length > 0);
  const hasTargets = Object.values(targets).some((value) => value != null);

  return (
    <Page>
      <PageHeader
        icon={HeartPulse}
        title="Body"
        description="Weight, body fat, measurements, sleep and steps. One entry per day, with deltas and trends against your targets."
      />

      {totalEntries === 0 ? (
        <EmptyState
          icon={HeartPulse}
          title="No body metrics logged yet."
          action={
            <Link
              href="#body-log"
              className="inline-flex h-11 items-center gap-2 rounded-md bg-accent px-3.5 text-[13px] font-medium text-white transition-colors duration-150 ease-out hover:bg-accent-hover md:h-9"
            >
              <Plus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              Log today&apos;s metrics
            </Link>
          }
        />
      ) : (
        <Section
          title="Latest values"
          description={`Most recent reading for each metric, compared with 7 days earlier.${
            latestDate ? ` Latest entry ${formatDate(latestDate)}.` : ""
          }`}
        >
          <div className="grid grid-cols-2 gap-x-6 gap-y-7 sm:grid-cols-3 lg:grid-cols-4">
            {metricsWithData.map((metric) => {
              const config = BODY_METRIC_FIELDS[metric];
              const item = latest[metric];
              if (!item) return null;
              const suffix = unitSuffix(config.unit);
              const target = item.target;
              return (
                <StatTile
                  key={metric}
                  label={config.label}
                  value={`${formatMetric(item.value)}${suffix}`}
                  delta={
                    item.delta7 != null
                      ? `${formatDelta(item.delta7, config.unit)} vs 7d`
                      : "No 7d baseline"
                  }
                  deltaTone={goalTone(metric, item.delta7)}
                  hint={
                    target != null
                      ? `Target ${formatMetric(target)}${suffix}`
                      : "No target set"
                  }
                />
              );
            })}
          </div>
        </Section>
      )}

      {hasChartData ? (
        <Section
          title="Trends"
          description="Dashed lines mark your targets. Weight shows a 7-day moving average; sleep and steps are weekly averages."
        >
          <BodyCharts
            series={series}
            weightSeries={weightSeries}
            targets={targets}
          />
        </Section>
      ) : null}

      <BodyTracker
        today={today}
        rows={history.map((row) => ({
          id: row.id,
          date: row.date,
          weight: row.weight,
          bodyFat: row.bodyFat,
          waist: row.waist,
          chest: row.chest,
          arm: row.arm,
          sleepHours: row.sleepHours,
          steps: row.steps,
          note: row.note,
        }))}
      />

      <Section
        title="Targets"
        description="Reference lines on the charts and distance from target on the latest values."
      >
        <details className="group" open={totalEntries === 0}>
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
            <Target
              className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-90"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {hasTargets ? "Edit targets" : "Set targets"}
          </summary>
          <div className="mt-4">
            <BodyTargetsForm targets={targets} />
          </div>
        </details>
      </Section>
    </Page>
  );
}
