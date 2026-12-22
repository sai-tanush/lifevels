import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronRight, Flame, Target, Trophy } from "lucide-react";
import { asc } from "drizzle-orm";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { YearHeatmap } from "@/components/charts/YearHeatmap";
import { TrackerLogForm } from "@/components/trackers/TrackerLogForm";
import { TrackerHistory, type HistoryLog } from "@/components/trackers/TrackerHistory";
import { TrackerActivityProvider } from "@/components/trackers/TrackerActivityProvider";
import { TrackerMonthlyChart } from "@/components/trackers/TrackerMonthlyChart";
import { TrackerSettingsPanel } from "@/components/trackers/TrackerSettingsPanel";
import { formatValue } from "@/components/trackers/format";
import { areaColorVar } from "@/lib/area-colors";
import { todayISO, yearOf } from "@/lib/dates";
import { formatPercent } from "@/lib/format";
import { resolveIcon } from "@/lib/icons";
import { getDb } from "@/server/db/context";
import { areas } from "@/server/db/schema";
import {
  getTrackerDetail,
  isBadmintonTracker,
  streakUnitLabel,
  trackerKindLabel,
  type StreakUnit,
} from "@/server/services/trackers";
import { getAppSettings } from "@/server/settings";

type Params = Promise<{ id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { id } = await params;
  const detail = await getTrackerDetail(id, yearOf(todayISO()), todayISO());
  return { title: detail ? detail.tracker.name : "Tracker" };
}

function streakHint(unit: StreakUnit, current: boolean, atMost = false): string {
  if (unit === "week") {
    if (atMost) {
      return current
        ? "Stay within the weekly limit to extend it."
        : "Stay within the weekly limit to start one.";
    }
    return current ? "Hit the weekly target to extend it." : "Hit the weekly target to start one.";
  }
  if (unit === "month") {
    if (atMost) {
      return current
        ? "Stay within the monthly limit to extend it."
        : "Stay within the monthly limit to start one.";
    }
    return current
      ? "Hit the monthly target to extend it."
      : "Hit the monthly target to start one.";
  }
  if (atMost) {
    return current
      ? "Stay within the daily limit to extend it."
      : "Log within the daily limit to start one.";
  }
  return current ? "Keep it going today." : "Log today to start one.";
}

function bestStreakHint(unit: StreakUnit, hasBest: boolean, atMost = false): string {
  if (!hasBest) return "No streaks hit yet.";
  if (unit === "week") {
    return atMost ? "Longest run of weeks within limit." : "Longest run of weeks hitting target.";
  }
  if (unit === "month") {
    return atMost ? "Longest run of months within limit." : "Longest run of months hitting target.";
  }
  return atMost ? "Longest run of days within limit." : "Longest run of consecutive days.";
}

export default async function TrackerPage({ params }: { params: Params }) {
  const db = await getDb();
  const { id } = await params;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const year = yearOf(today);
  const detail = await getTrackerDetail(id, year, today);
  if (!detail) notFound();

  const {
    tracker,
    logs,
    streaks,
    period,
    yearData,
    yearTotal,
    yearActiveDays,
    monthly,
    badminton,
  } = detail;
  const Icon = resolveIcon(tracker.icon);
  const color = tracker.areaColor ? areaColorVar(tracker.areaColor) : "var(--accent)";
  const badmintonMode = isBadmintonTracker(tracker);
  const atMost = tracker.targetDirection === "at_most";
  const targetValue =
    tracker.targetValue != null && tracker.targetValue > 0 ? tracker.targetValue : null;
  const hasTarget = targetValue != null;
  const unitSuffix = tracker.unit ? ` ${tracker.unit}` : "";
  const targetText =
    tracker.kind === "bool"
      ? "one check-in per day"
      : targetValue != null
        ? `${atMost ? "at most " : ""}${formatValue(targetValue)}${unitSuffix} per ${tracker.targetPeriod}`
        : "no target set";
  const description = [
    trackerKindLabel(tracker.kind),
    tracker.areaName ? tracker.areaName : null,
    `Target: ${targetText}`,
  ]
    .filter(Boolean)
    .join(" · ");

  const areaRows = await db
    .select({ id: areas.id, name: areas.name })
    .from(areas)
    .orderBy(asc(areas.sortOrder), asc(areas.name));

  const historyLogs: HistoryLog[] = logs.map((log) => ({
    id: log.id,
    date: log.date,
    value: log.value,
    note: log.note,
    meta: log.meta ?? null,
  }));

  const progressMax =
    period.target != null && period.target > 0 ? period.target : Math.max(period.total, 1);
  const overLimit =
    atMost && targetValue != null && period.total > targetValue + 1e-9;
  const completionValue =
    tracker.kind === "bool"
      ? period.total > 0
        ? "Done"
        : "Not yet"
      : atMost && hasTarget
        ? overLimit
          ? "Over limit"
          : "Within limit"
        : formatPercent(period.completionPct ?? 0);
  const completionHint =
    period.target != null && period.target > 0
      ? `${formatValue(period.total)} / ${formatValue(period.target)}${unitSuffix} ${period.label}${atMost ? " limit" : ""}`
      : `${formatValue(period.total)}${unitSuffix} ${period.label}`;

  return (
    <Page>
      <TrackerActivityProvider initialLogs={historyLogs}>
      <div className="mb-4 flex items-center gap-1.5 text-[12px] text-text-muted">
        <Link
          href="/hobbies"
          className="inline-flex h-11 items-center gap-1.5 transition-colors duration-150 ease-out hover:text-text lg:h-8"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          Hobbies
        </Link>
        <ChevronRight
          className="h-3.5 w-3.5 text-text-muted/70"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        <span className="truncate text-text">{tracker.name}</span>
      </div>

      <PageHeader
        icon={Icon}
        title={tracker.name}
        description={description}
        actions={
          tracker.active ? null : (
            <span className="rounded-[4px] bg-bg-muted px-2 py-1 text-[11px] font-medium text-text-muted">
              Archived
            </span>
          )
        }
      />

      <Section title={`Target · ${period.label}`} description="Progress for the current period.">
        <div className="grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4">
          <StatTile
            label="Current streak"
            value={streakUnitLabel(streaks.unit, streaks.current)}
            hint={streakHint(streaks.unit, streaks.current > 0, atMost)}
          />
          <StatTile
            label="Best streak"
            value={streakUnitLabel(streaks.unit, streaks.best)}
            hint={bestStreakHint(streaks.unit, streaks.best > 0, atMost)}
          />
          <StatTile
            label={atMost ? "Limit status" : "Target completion"}
            value={completionValue}
            hint={completionHint}
          />
          <StatTile
            label={`Total in ${year}`}
            value={`${formatValue(yearTotal)}${unitSuffix ? ` ${tracker.unit}` : ""}`}
            hint={`${yearActiveDays} active ${yearActiveDays === 1 ? "day" : "days"}`}
          />
        </div>
        {tracker.kind !== "bool" ? (
          <div className="mt-5 max-w-[480px]">
            <ProgressBar
              value={period.total}
              max={progressMax}
              label={atMost ? `${period.label} limit used` : `${period.label} progress`}
              valueLabel={
                period.target != null && period.target > 0
                  ? `${formatValue(period.total)} / ${formatValue(period.target)}${unitSuffix}`
                  : `${formatValue(period.total)}${unitSuffix}`
              }
              color={overLimit ? "var(--danger)" : color}
            />
          </div>
        ) : null}
      </Section>

      {badminton ? (
        <Section title="Badminton record" description="Matches and intensity per session.">
          <div className="grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4">
            <StatTile
              label="Sessions"
              value={formatValue(badminton.sessions)}
              hint={`${formatValue(badminton.totalMinutes)} min on court`}
            />
            <StatTile
              label="Matches played"
              value={formatValue(badminton.matchesPlayed)}
              hint={`${formatValue(badminton.matchesWon)} won`}
            />
            <StatTile
              label="Win rate"
              value={badminton.winRate != null ? formatPercent(badminton.winRate) : "—"}
              hint={
                badminton.matchesPlayed > 0
                  ? `${badminton.matchesWon} / ${badminton.matchesPlayed} matches`
                  : "Add matches played to a log."
              }
            />
            <StatTile
              label="Avg intensity"
              value={badminton.avgIntensity != null ? `${badminton.avgIntensity} / 5` : "—"}
              hint="Self-rated effort per session."
            />
          </div>
        </Section>
      ) : null}

      <section className="border-t border-border py-8 md:py-12">
        <div className="mb-3">
          <h3 className="text-[14px] font-semibold leading-snug text-text">Year heatmap</h3>
          <p className="text-[12px] text-text-muted">
            {formatValue(yearTotal)}
            {unitSuffix} logged across {yearActiveDays} {yearActiveDays === 1 ? "day" : "days"} in{" "}
            {detail.year}.
          </p>
        </div>
        <YearHeatmap data={yearData} year={detail.year} color={color} unit={tracker.unit} />
      </section>

      <section className="border-t border-border py-8 md:py-12">
        <TrackerMonthlyChart data={monthly} unit={tracker.unit} color={color} />
      </section>

      <Section
        title="Add a log"
        description={
          badmintonMode ? "Duration, matches and intensity." : "Backfill a day or log today."
        }
      >
        <TrackerLogForm
          tracker={{
            id: tracker.id,
            name: tracker.name,
            kind: tracker.kind,
            unit: tracker.unit,
          }}
          badminton={badmintonMode}
          today={today}
        />
      </Section>

      <Section
        title="History"
        description={`${logs.length} ${logs.length === 1 ? "entry" : "entries"}, newest first.`}
      >
        <TrackerHistory
          logs={historyLogs}
          tracker={{ id: tracker.id, kind: tracker.kind, unit: tracker.unit }}
          badminton={badmintonMode}
        />
      </Section>

      <Section title="Tracker settings" description="Rename, retarget, archive or delete.">
        <details className="group">
          <summary className="inline-flex cursor-pointer list-none items-center gap-2 text-[13px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text [&::-webkit-details-marker]:hidden">
            <Target
              className="h-4 w-4 transition-transform duration-150 ease-out group-open:rotate-90"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            Edit tracker
          </summary>
          <div className="mt-4">
            <TrackerSettingsPanel
              tracker={{
                id: tracker.id,
                name: tracker.name,
                icon: tracker.icon,
                areaId: tracker.areaId,
                kind: tracker.kind,
                unit: tracker.unit,
                targetValue: tracker.targetValue,
                targetPeriod: tracker.targetPeriod,
                targetDirection: tracker.targetDirection,
                active: tracker.active,
                sortOrder: tracker.sortOrder,
                createdAt: tracker.createdAt,
                updatedAt: tracker.updatedAt,
                areaName: tracker.areaName,
                areaColor: tracker.areaColor,
              }}
              areas={areaRows}
              canDelete
            />
          </div>
        </details>
      </Section>

      {streaks.current > 0 ? (
        <p className="flex items-center gap-1.5 border-t border-border pt-6 text-[12px] text-text-muted">
          <Flame className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          {streakUnitLabel(streaks.unit, streaks.current)} in a row.
          {streaks.current >= streaks.best && streaks.best > 1 ? (
            <>
              <Trophy className="ml-1 h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Personal best.
            </>
          ) : null}
        </p>
      ) : null}
      </TrackerActivityProvider>
    </Page>
  );
}
