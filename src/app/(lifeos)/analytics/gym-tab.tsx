import Link from "next/link";
import { Dumbbell } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { ChartEmpty, ChartFrame, ChartLegend } from "@/components/charts/chart-frame";
import { entityColors, muscleColor } from "@/components/charts/entity-colors";
import {
  GymXpChart,
  LineTrendChart,
  SessionsPerWeekChart,
  VolumeByMuscleChart,
} from "@/components/charts/lazy";
import { TimelineList } from "@/components/charts/timeline";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import type { AnalyticsPageData } from "@/server/services/analytics";
import { formatPercent } from "@/lib/format";
import { NOT_ENOUGH_DATA, capitalize, deltaText, fmtHours, fmtNum, rollingAverage } from "./shared";

export function GymTab({ data }: { data: AnalyticsPageData }) {
  const { range, gym } = data;
  if (!gym) return null;
  const { tiles, xp, volume, sessions, prs, quests } = gym;
  const prev = range.previousShort;
  const compare = range.compare;

  const hasAnyGym =
    tiles.sessions > 0 ||
    tiles.durationMin > 0 ||
    prs.length > 0 ||
    quests.cleared + quests.failed > 0;
  if (!hasAnyGym) {
    return (
      <EmptyState
        icon={Dumbbell}
        title={`No workouts logged in ${range.label} yet.`}
        action={
          <Link href="/gym" className="text-[13px] font-medium text-accent-text hover:underline">
            Open gym
          </Link>
        }
      />
    );
  }

  const sessionDelta = deltaText(tiles.sessions, tiles.previousSessions, {
    kind: "count",
    compare,
    previousShort: prev,
  });
  const xpDelta = deltaText(tiles.xpEarned, tiles.previousXp, {
    kind: "xp",
    compare,
    previousShort: prev,
  });

  const volumeSeries = volume.series.map((entry) => ({
    ...entry,
    name: capitalize(entry.name),
  }));
  const muscleTotals = new Map<string, number>();
  for (const point of volume.points) {
    for (const entry of volumeSeries) {
      muscleTotals.set(
        entry.key,
        (muscleTotals.get(entry.key) ?? 0) + Number(point[entry.key] ?? 0),
      );
    }
  }
  const sortedMuscles = [...muscleTotals.entries()].sort((a, b) => b[1] - a[1]);
  const totalVolume = sortedMuscles.reduce((sum, [, value]) => sum + value, 0);
  const topMuscle = sortedMuscles[0];
  const volumeTakeaway =
    volume.points.length > 0 && topMuscle
      ? `${fmtNum(totalVolume)} kg lifted in ${range.label} — ${capitalize(topMuscle[0])} led with ${fmtNum(topMuscle[1])} kg.`
      : `No weighted sets logged in ${range.label}.`;

  const sessionPoints = sessions.points.map((point) => ({
    label: point.label,
    full: point.full,
    value: point.sessions,
  }));
  const sessionAverage = rollingAverage(
    sessionPoints.map((point) => point.value),
    4,
  );
  const hasSessions = sessionPoints.some((point) => point.value > 0);
  const sessionsTakeaway =
    tiles.sessions > 0
      ? `${tiles.sessions} ${tiles.sessions === 1 ? "session" : "sessions"} · ${fmtHours(tiles.durationMin)} trained in ${range.label}.`
      : `No workouts logged in ${range.label}.`;

  const prTakeaway =
    prs.length > 0
      ? `${prs.length} personal ${prs.length === 1 ? "record" : "records"} set in ${range.label}.`
      : `No personal records in ${range.label}.`;

  const questTakeaway =
    quests.rate != null
      ? `${formatPercent(quests.rate)} cleared — ${quests.cleared} cleared, ${quests.failed} failed${quests.active > 0 ? `, ${quests.active} still active` : ""}.`
      : `No quests resolved in ${range.label}.`;

  const hasXpProgress = xp.points.some((point) => point.xp > 0);
  const hasTraining = volume.points.length > 0 || hasSessions;
  const hasRecords = prs.length > 0 || quests.points.some((point) => point.rate != null);
  return (
    <div>
      <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-6 @min-[640px]:grid-cols-4 md:mb-12">
        <StatTile
          label="Sessions"
          value={fmtNum(tiles.sessions)}
          delta={sessionDelta.text}
          deltaTone={sessionDelta.tone}
          hint={`${fmtHours(tiles.durationMin)} · ${compare ? `${fmtNum(tiles.previousSessions)} in ${prev}` : range.label}`}
        />
        <StatTile
          label="XP earned"
          value={fmtNum(tiles.xpEarned)}
          delta={xpDelta.text}
          deltaTone={xpDelta.tone}
          hint={`${fmtNum(tiles.totalXp)} XP total`}
        />
        <StatTile
          label="Gym level"
          value={`Lv ${tiles.level} · ${tiles.rank}`}
          hint={`Hunter · ${fmtNum(tiles.totalXp)} XP total`}
        />
        <StatTile
          label="Quest clear rate"
          value={quests.rate == null ? "—" : formatPercent(quests.rate)}
          hint={`${tiles.questCleared} of ${tiles.questResolved} resolved quests`}
        />
      </div>

      {hasXpProgress ? (
      <Section title="Progress" description="Gym XP earned and Gym level.">
        <ChartFrame
          title="Gym XP and level over time"
          takeaway={
            xp.points.length > 0
              ? `Gym level ${tiles.level} (Rank ${tiles.rank}) · ${fmtNum(tiles.totalXp)} XP total, ${fmtNum(tiles.xpEarned)} earned in ${range.label}.`
              : `No XP events in ${range.label} yet.`
          }
        >
          {xp.points.some((point) => point.xp > 0) ? (
            <GymXpChart data={xp.points} height={250} />
          ) : (
            <ChartEmpty
              message={NOT_ENOUGH_DATA}
              action={
                <Link href="/gym" className="text-[13px] font-medium text-accent-text hover:underline">
                  Open gym
                </Link>
              }
            />
          )}
        </ChartFrame>
      </Section>
      ) : null}

      {hasTraining ? (
      <Section title="Training" description="Volume by muscle group and sessions.">
        <div className="grid gap-x-10 gap-y-8 @min-[1100px]:grid-cols-2">
          <ChartFrame title="Volume by muscle group" takeaway={volumeTakeaway}>
            {volume.points.length > 0 && volumeSeries.length > 0 ? (
              <>
                <ChartLegend
                  items={volumeSeries.map((entry) => ({ label: entry.name, color: entry.color }))}
                />
                <VolumeByMuscleChart data={volume.points} series={volumeSeries} height={280} />
              </>
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link href="/gym" className="text-[13px] font-medium text-accent-text hover:underline">
                    Log a workout
                  </Link>
                }
              />
            )}
          </ChartFrame>

          <ChartFrame title="Sessions per week" takeaway={sessionsTakeaway}>
            {hasSessions ? (
              <>
                <ChartLegend
                  items={[
                    { label: "Sessions", color: entityColors.sessions },
                    { label: "4-week average", color: entityColors.accent },
                  ]}
                />
                <SessionsPerWeekChart
                  data={sessionPoints.map((point, index) => ({
                    ...point,
                    avg: sessionAverage[index],
                  }))}
                  color={entityColors.sessions}
                  avgColor={entityColors.accent}
                  height={280}
                />
              </>
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link href="/gym" className="text-[13px] font-medium text-accent-text hover:underline">
                    Log a workout
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
      </Section>
      ) : null}

      {hasRecords ? (
      <Section title="Records & quests" description="Personal bests and quests.">
        <div className="grid gap-x-10 gap-y-8 @min-[800px]:grid-cols-2">
          <ChartFrame title="Personal records" takeaway={prTakeaway}>
            {prs.length > 0 ? (
              <TimelineList
                limit={12}
                items={prs.map((pr) => ({
                  id: pr.id,
                  date: pr.date,
                  title: pr.exercise,
                  meta: `${capitalize(pr.muscleGroup)} · ${capitalize(pr.metric)}`,
                  color: muscleColor(pr.muscleGroup),
                  trailing:
                    `${fmtNum(pr.value, pr.value % 1 === 0 ? 0 : 1)} ${pr.unitLabel}`.trim(),
                }))}
              />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link href="/gym" className="text-[13px] font-medium text-accent-text hover:underline">
                    Open gym
                  </Link>
                }
              />
            )}
          </ChartFrame>

          <ChartFrame title="Quest clear rate" takeaway={questTakeaway}>
            {quests.points.some((point) => point.rate != null) ? (
              <LineTrendChart
                data={quests.points.map((point) => ({
                  label: point.label,
                  full: point.full,
                  rate: point.rate,
                }))}
                series={[{ key: "rate", name: "Cleared", color: entityColors.quests }]}
                format="percent"
                yDomain={[0, 100]}
                yTicks={[0, 25, 50, 75, 100]}
                height={240}
              />
            ) : (
              <ChartEmpty
                message={NOT_ENOUGH_DATA}
                action={
                  <Link href="/gym" className="text-[13px] font-medium text-accent-text hover:underline">
                    Open gym
                  </Link>
                }
              />
            )}
          </ChartFrame>
        </div>
      </Section>
      ) : null}
    </div>
  );
}
