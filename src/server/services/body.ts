import { asc, eq, inArray } from "drizzle-orm";
import { addDays } from "@/lib/dates";
import {
  BODY_METRIC_FIELDS,
  BODY_METRIC_KEYS,
  BODY_TARGET_SETTING_KEYS,
  type BodyMetricKey,
  type BodyTargets,
} from "@/components/body/metrics";
import { getDb } from "@/server/db/context";
import { bodyMetrics, settings, type BodyMetric } from "@/server/db/schema";

export {
  BODY_METRIC_FIELDS,
  BODY_METRIC_KEYS,
  BODY_TARGET_SETTING_KEYS,
  type BodyMetricKey,
  type BodyTargets,
};

export type BodyDeltaTone = "positive" | "negative" | "muted";

export type BodyLatest = {
  value: number;
  date: string;
  delta7: number | null;
  delta30: number | null;
  tone7: BodyDeltaTone;
  tone30: BodyDeltaTone;
  target: number | null;
};

export type BodyMetricPoint = { date: string; value: number };
export type WeightPoint = { date: string; weight: number; movingAvg: number };

export type BodyOverview = {
  latest: Record<BodyMetricKey, BodyLatest | null>;
  series: Record<BodyMetricKey, BodyMetricPoint[]>;
  weightSeries: WeightPoint[];
  targets: BodyTargets;
  history: BodyMetric[];
  latestDate: string | null;
  totalEntries: number;
};

export type BodyMetricInput = Partial<Record<BodyMetricKey, number | null>> & {
  date: string;
  note?: string | null;
};

export async function getBodyTargets(): Promise<BodyTargets> {
  const db = await getDb();
  const keys = Object.values(BODY_TARGET_SETTING_KEYS);
  const rows = await db
    .select({ key: settings.key, value: settings.value })
    .from(settings)
    .where(inArray(settings.key, keys));
  const byKey = new Map(rows.map((row) => [row.key, row.value]));
  const targets: BodyTargets = {};
  for (const metric of BODY_METRIC_KEYS) {
    const raw = byKey.get(BODY_TARGET_SETTING_KEYS[metric]);
    if (!raw) continue;
    const num = Number(raw);
    if (Number.isFinite(num) && num > 0) targets[metric] = num;
  }
  return targets;
}

export async function listBodyMetrics(): Promise<BodyMetric[]> {
  const db = await getDb();
  return db.select().from(bodyMetrics).orderBy(asc(bodyMetrics.date));
}

export async function getBodyMetricByDate(date: string): Promise<BodyMetric | null> {
  const db = await getDb();
  const [row] = await db.select().from(bodyMetrics).where(eq(bodyMetrics.date, date)).limit(1);
  return row ?? null;
}

/** Upsert one day's metrics, preserving columns that were not supplied. */
export async function saveBodyMetric(input: BodyMetricInput): Promise<{ id: string }> {
  const db = await getDb();
  const existing = await getBodyMetricByDate(input.date);
  const patch: Partial<BodyMetric> = { updatedAt: new Date() };
  for (const metric of BODY_METRIC_KEYS) {
    const value = input[metric];
    if (value !== undefined && value !== null) {
      patch[BODY_METRIC_FIELDS[metric].column] = value;
    }
  }
  if (input.note !== undefined) patch.note = input.note;

  if (existing) {
    await db.update(bodyMetrics).set(patch).where(eq(bodyMetrics.id, existing.id));
    return { id: existing.id };
  }
  const [inserted] = await db
    .insert(bodyMetrics)
    .values({
      date: input.date,
      weight: input.weight ?? null,
      bodyFat: input.bodyFat ?? null,
      waist: input.waist ?? null,
      chest: input.chest ?? null,
      arm: input.arm ?? null,
      sleepHours: input.sleepHours ?? null,
      steps: input.steps ?? null,
      note: input.note ?? null,
    })
    .returning({ id: bodyMetrics.id });
  return { id: inserted.id };
}

function metricValue(row: BodyMetric, metric: BodyMetricKey): number | null {
  const value = row[BODY_METRIC_FIELDS[metric].column];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function deltaTone(latest: number, past: number, target: number | null | undefined): BodyDeltaTone {
  if (target == null) return "muted";
  const previousDistance = Math.abs(past - target);
  const nextDistance = Math.abs(latest - target);
  if (nextDistance < previousDistance) return "positive";
  if (nextDistance > previousDistance) return "negative";
  return "muted";
}

function valueOnOrBefore(entries: BodyMetricPoint[], cutoff: string): BodyMetricPoint | null {
  let match: BodyMetricPoint | null = null;
  for (const entry of entries) {
    if (entry.date <= cutoff) match = entry;
    else break;
  }
  return match;
}

export function buildWeightSeries(rows: BodyMetric[]): WeightPoint[] {
  const points: { date: string; weight: number }[] = [];
  for (const row of rows) {
    if (typeof row.weight === "number" && Number.isFinite(row.weight)) {
      points.push({ date: row.date, weight: row.weight });
    }
  }
  const result: WeightPoint[] = [];
  let windowStart = 0;
  let windowSum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const current = points[i];
    windowSum += current.weight;
    const cutoff = addDays(current.date, -6);
    while (points[windowStart].date < cutoff) {
      windowSum -= points[windowStart].weight;
      windowStart += 1;
    }
    const count = i - windowStart + 1;
    result.push({
      date: current.date,
      weight: current.weight,
      movingAvg: Math.round((windowSum / count) * 100) / 100,
    });
  }
  return result;
}

export async function getBodyOverview(today: string): Promise<BodyOverview> {
  const [rows, targets] = await Promise.all([listBodyMetrics(), getBodyTargets()]);
  const series = {} as Record<BodyMetricKey, BodyMetricPoint[]>;
  for (const metric of BODY_METRIC_KEYS) {
    series[metric] = [];
  }
  for (const row of rows) {
    for (const metric of BODY_METRIC_KEYS) {
      const value = metricValue(row, metric);
      if (value != null) series[metric].push({ date: row.date, value });
    }
  }

  const latest = {} as Record<BodyMetricKey, BodyLatest | null>;
  const cutoff7 = addDays(today, -7);
  const cutoff30 = addDays(today, -30);
  for (const metric of BODY_METRIC_KEYS) {
    const entries = series[metric];
    if (entries.length === 0) {
      latest[metric] = null;
      continue;
    }
    const last = entries[entries.length - 1];
    const past7 = valueOnOrBefore(entries, cutoff7);
    const past30 = valueOnOrBefore(entries, cutoff30);
    const delta7 = past7 ? Math.round((last.value - past7.value) * 100) / 100 : null;
    const delta30 = past30 ? Math.round((last.value - past30.value) * 100) / 100 : null;
    latest[metric] = {
      value: last.value,
      date: last.date,
      delta7,
      delta30,
      tone7:
        delta7 != null && past7 ? deltaTone(last.value, past7.value, targets[metric]) : "muted",
      tone30:
        delta30 != null && past30 ? deltaTone(last.value, past30.value, targets[metric]) : "muted",
      target: targets[metric] ?? null,
    };
  }

  const history = [...rows].reverse();
  const latestDate = history.length > 0 ? history[0].date : null;

  return {
    latest,
    series,
    weightSeries: buildWeightSeries(rows),
    targets,
    history,
    latestDate,
    totalEntries: rows.length,
  };
}
