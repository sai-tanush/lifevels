import Link from "next/link";
import { HeartPulse } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ChartEmpty, ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { entityColors } from "@/components/charts/entity-colors";
import { LineTrendChart, SleepMoodScatter } from "@/components/charts/lazy";
import { Section } from "@/components/lifeos/section";
import type { AnalyticsPageData } from "@/server/services/analytics";
import { NOT_ENOUGH_DATA, fmtNum } from "./shared";

function paddedDomain(values: number[]): [number, number] {
  if (values.length === 0) return [0, 1];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || Math.max(Math.abs(max) * 0.1, 1);
  const pad = span * 0.16;
  return [Math.floor((min - pad) * 10) / 10, Math.ceil((max + pad) * 10) / 10];
}

export function BodyTab({ data }: { data: AnalyticsPageData }) {
  const { range, body } = data;
  if (!body) return null;
  const { weight, measurements, sleepMood } = body;
  if (
    weight.points.length === 0 &&
    sleepMood.points.length === 0 &&
    measurements.every((item) => item.points.length === 0)
  ) {
    return (
      <EmptyState
        icon={HeartPulse}
        title={`No body metrics logged in ${range.label} yet.`}
        action={
          <Link href="/body" className="text-[13px] font-medium text-accent-text hover:underline">
            Log body metrics
          </Link>
        }
      />
    );
  }
  const measurementsWithData = measurements.filter((item) => item.points.length >= 2);
  const weightValues = weight.points.flatMap((point) => [point.weight, point.movingAvg]);
  if (weight.target != null) weightValues.push(weight.target);
  const weightTakeaway =
    weight.latest != null
      ? `Latest ${fmtNum(weight.latest, 1)} kg${
          weight.change != null
            ? ` · ${weight.change > 0 ? "+" : ""}${fmtNum(weight.change, 1)} kg over ${range.label}`
            : ""
        }${weight.target != null ? ` · target ${fmtNum(weight.target, 1)} kg` : ""}.`
      : `No weight entries in ${range.label}.`;

  const hasWeightSleep = weight.points.length > 0 || sleepMood.points.length > 0;
  return (
    <div>
      {hasWeightSleep ? (
      <Section title="Weight & sleep" description="Daily readings against targets.">
        <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
          <ChartFrame title="Weight trend" takeaway={weightTakeaway}>
            {weight.points.length >= 2 ? (
              <>
                <ChartLegend
                  items={[
                    { label: "Weight", color: entityColors.weight },
                    { label: "7-day average", color: entityColors.movingAvg },
                  ]}
                />
                <LineTrendChart
                  data={weight.points.map((point) => ({
                    label: point.label,
                    full: point.full,
                    weight: point.weight,
                    movingAvg: point.movingAvg,
                  }))}
                  series={[
                    { key: "weight", name: "Weight", color: entityColors.weight },
                    {
                      key: "movingAvg",
                      name: "7-day avg",
                      color: entityColors.movingAvg,
                      dashed: true,
                    },
                  ]}
                  format="decimal"
                  unit="kg"
                  yDomain={paddedDomain(weightValues)}
                  referenceLine={
                    weight.target != null
                      ? { y: weight.target, label: `Target ${fmtNum(weight.target, 1)} kg` }
                      : undefined
                  }
                  height={250}
                />
              </>
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/body"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Log weight
                  </Link>
                }
              />
            )}
          </ChartFrame>

          <ChartFrame
            title="Sleep vs mood"
            takeaway={
              sleepMood.hint ?? `Log sleep and mood on the same day to see how they line up.`
            }
          >
            {sleepMood.points.length >= 2 ? (
              <SleepMoodScatter
                points={sleepMood.points.map((point) => ({
                  date: point.date,
                  sleepHours: point.sleepHours,
                  mood: point.mood,
                }))}
                height={240}
              />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link
                    href="/body"
                    className="text-[13px] font-medium text-accent-text hover:underline"
                  >
                    Log body metrics
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
      </Section>
      ) : null}

      {measurementsWithData.length > 0 ? (
      <Section title="Measurements" description="Body fat, waist, chest and arm.">
        {measurementsWithData.length > 0 ? (
          <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
            {measurementsWithData.map((item) => {
              const values = item.points.map((point) => point.value);
              if (item.target != null) values.push(item.target);
              const color =
                item.metric === "bodyFat"
                  ? entityColors.bodyFat
                  : item.metric === "waist"
                    ? entityColors.waist
                    : item.metric === "chest"
                      ? entityColors.chest
                      : entityColors.arm;
              const unitSuffix = item.unit === "%" ? "%" : ` ${item.unit}`;
              const takeaway = `Latest ${fmtNum(item.latest ?? 0, 1)}${unitSuffix}${
                item.change != null
                  ? ` · ${item.change > 0 ? "+" : ""}${fmtNum(item.change, 1)}${unitSuffix}`
                  : ""
              }${item.target != null ? ` · target ${fmtNum(item.target, 1)}${unitSuffix}` : ""}.`;
              return (
                <ChartFrame key={item.metric} title={item.label} takeaway={takeaway}>
                  <LineTrendChart
                    data={item.points.map((point) => ({
                      label: point.label,
                      full: point.full,
                      value: point.value,
                    }))}
                    series={[{ key: "value", name: item.label, color }]}
                    format="decimal"
                    unit={item.unit === "%" ? "%" : item.unit}
                    yDomain={paddedDomain(values)}
                    referenceLine={
                      item.target != null
                        ? { y: item.target, label: `Target ${fmtNum(item.target, 1)}${unitSuffix}` }
                        : undefined
                    }
                    height={205}
                  />
                </ChartFrame>
              );
            })}
          </div>
        ) : (
          <ChartEmpty
            message={NOT_ENOUGH_DATA}
            action={
              <Link href="/body" className="text-[13px] font-medium text-accent-text hover:underline">
                Log measurements
              </Link>
            }
          />
        )}
      </Section>
      ) : null}
    </div>
  );
}
