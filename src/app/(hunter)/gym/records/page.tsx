import type { Metadata } from "next";
import Link from "next/link";
import {
  ArrowRight,
  Crown,
  Dumbbell,
  Flame,
  Gem,
  Lock,
  Medal,
  Mountain,
  Plus,
  Scroll,
  Shield,
  Star,
  Sword,
  Target,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { and, eq, isNotNull, lte } from "drizzle-orm";
import { formatDate } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import { workouts, xpEvents } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import { MUSCLE_LABELS, getGymRecords } from "@/server/services/gym";
import { SystemPanel } from "@/components/hunter/system-panel";
import { StatChip } from "@/components/hunter/stat-chip";
import { RankBadge } from "@/components/hunter/rank-badge";
import { XPBar } from "@/components/hunter/xp-bar";
import { XPLevelChart, MuscleVolumeChart } from "@/components/hunter/records-charts";
import { WorkoutHistory } from "@/components/hunter/workout-history";
import { formatMetricValue, formatNumber } from "@/components/hunter/format";
import { CountUp } from "@/components/hunter/count-up";
import { aggregateXpByWeek } from "@/components/hunter/xp-daily";

export const metadata: Metadata = { title: "Records" };

const ACHIEVEMENT_ICONS: Record<string, LucideIcon> = {
  sword: Sword,
  flame: Flame,
  dumbbell: Dumbbell,
  trophy: Trophy,
  zap: Zap,
  shield: Shield,
  mountain: Mountain,
  scroll: Scroll,
  medal: Medal,
  target: Target,
  gem: Gem,
  star: Star,
  crown: Crown,
};

type PrGroup = {
  exerciseId: string;
  exerciseName: string;
  muscleGroup: string;
  date: string;
  weight: number | null;
  oneRm: number | null;
  reps: number | null;
  distance: number | null;
};

export default async function GymRecordsPage() {
  const db = await getDb();
  const [data, settings] = await Promise.all([getGymRecords(), getAppSettings()]);
  const { player, totals } = data;
  const isFresh = totals.workouts === 0 && totals.prs === 0;

  const [xpRows, sessionRows] = await Promise.all([
    db
      .select({ ts: xpEvents.ts, xp: xpEvents.xp })
      .from(xpEvents)
      .where(eq(xpEvents.module, "gym")),
    db
      .select({ date: workouts.date })
      .from(workouts)
      .where(and(isNotNull(workouts.durationMin), lte(workouts.date, data.today))),
  ]);
  const weeklyXp = aggregateXpByWeek(xpRows, {
    today: data.today,
    weeks: 12,
    timezone: settings.timezone,
    sessionDates: sessionRows.map((row) => row.date),
  });

  const prGroups: PrGroup[] = [];
  for (const pr of data.prs) {
    let group = prGroups.find((item) => item.exerciseId === pr.exerciseId);
    if (!group) {
      group = {
        exerciseId: pr.exerciseId,
        exerciseName: pr.exerciseName,
        muscleGroup: pr.muscleGroup,
        date: pr.date,
        weight: null,
        oneRm: null,
        reps: null,
        distance: null,
      };
      prGroups.push(group);
    }
    if (pr.date > group.date) group.date = pr.date;
    if (pr.metric === "weight") group.weight = pr.value;
    else if (pr.metric === "one_rm") group.oneRm = pr.value;
    else if (pr.metric === "reps") group.reps = pr.value;
    else if (pr.metric === "distance") group.distance = pr.value;
  }

  return (
    <div className="w-full">
      <h1 className="sr-only">Records</h1>
      <div className="grid gap-5 min-[1100px]:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)] min-[1100px]:items-start">
        <SystemPanel
          eyebrow="Records"
          title="Hunter Archive"
          headerRight={<RankBadge rank={player.rank} size="md" showTitle />}
          className="min-w-0 min-[1100px]:col-start-1 min-[1100px]:row-start-1"
        >
          {isFresh ? (
            <div>
              <p className="sys-msg text-[12px]" data-tone="cyan">
                [No records yet. Complete a workout to begin.]
              </p>
              <p className="hunter-mono mt-2 text-[11px] leading-relaxed text-[#8FA9CC]">
                Finish one session to unlock your first XP, personal records and the First Blood
                achievement.
              </p>
              <Link href="/gym/log" className="hp-btn hp-btn-gold hp-btn-sm mt-3">
                <Plus className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
                Log first workout
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              {[
                { label: "Level / Rank", value: `Lv ${player.level} · ${player.rank}` },
                {
                  label: "Gym XP",
                  value: <CountUp value={totals.gymXp} />,
                },
                {
                  label: "Workouts",
                  value: <CountUp value={totals.workouts} />,
                },
                {
                  label: "Volume lifted",
                  value:
                    totals.volumeKg > 0 ? (
                      <>
                        <CountUp value={totals.volumeKg} /> kg
                      </>
                    ) : (
                      "Bodyweight"
                    ),
                },
              ].map((tile) => (
                <StatChip key={tile.label} label={tile.label} value={tile.value} />
              ))}
            </div>
          )}
          <div className="mt-4">
            <XPBar
              value={player.xpInto}
              max={player.xpNext}
              label={`Level ${player.level} progress`}
              valueLabel={
                <>
                  <CountUp value={player.xpInto} /> / {formatNumber(player.xpNext)} XP
                </>
              }
              color="#F5C451"
              height={9}
            />
          </div>
        </SystemPanel>

        <SystemPanel
          eyebrow="Progress"
          title="XP & level over time"
          className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-1"
        >
          {weeklyXp.length === 0 ? (
            <div className="py-6">
              <p className="sys-msg text-[12px]" data-tone="cyan">
                [No XP logged yet. Complete a workout to begin.]
              </p>
              <p className="hunter-mono mt-2 text-[11px] leading-relaxed text-[#8FA9CC]">
                Weekly XP, level-ups and progress over the last 12 weeks will chart here.
              </p>
            </div>
          ) : (
            <>
              <p className="hunter-mono mb-3 text-[11px] text-[#8FA9CC]">
                Last 12 weeks · XP per ISO week · gold ◆ = level up
              </p>
              <XPLevelChart data={weeklyXp} />
            </>
          )}
        </SystemPanel>

        <SystemPanel
          eyebrow="Training"
          title="Training load by muscle group"
          className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-2"
        >
          {data.muscleVolume.length === 0 ? (
            <div className="py-6">
              <p className="sys-msg text-[12px]" data-tone="cyan">
                [No sets logged yet. Complete a workout to begin.]
              </p>
              <p className="hunter-mono mt-2 text-[11px] leading-relaxed text-[#8FA9CC]">
                Training load by muscle group appears here after your first session.
              </p>
            </div>
          ) : (
            <>
              <p className="hunter-mono mb-3 text-[11px] text-[#8FA9CC]">
                {formatNumber(totals.volumeKg)} kg weighted volume all-time · includes bodyweight
                and timed sets
              </p>
              <MuscleVolumeChart data={data.muscleVolume} />
            </>
          )}
        </SystemPanel>

        <SystemPanel
          eyebrow="Lifts"
          title="Best lifts & marks"
          className="min-w-0 min-[1100px]:col-start-1 min-[1100px]:row-start-3"
        >
          {prGroups.length === 0 ? (
            <div>
              <p className="sys-msg text-[12px]" data-tone="cyan">
                [No records yet. Complete a workout to begin.]
              </p>
              <p className="hunter-mono mt-2 text-[11px] leading-relaxed text-[#8FA9CC]">
                Your best weight, reps and distance for each exercise will live here.
              </p>
              <Link href="/gym/log" className="hp-btn hp-btn-ghost hp-btn-sm mt-3">
                <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                Log workout
              </Link>
            </div>
          ) : (
            <ul className="space-y-2">
              {prGroups.map((group) => {
                const estOneRm =
                  group.oneRm ??
                  (group.weight != null && group.weight > 0 && group.reps != null && group.reps > 0
                    ? Math.round(group.weight * (1 + group.reps / 30) * 10) / 10
                    : null);
                const metrics: Array<{ label: string; value: string; color: string }> = [];
                if (group.weight != null) {
                  metrics.push({
                    label: "Max weight",
                    value: `${formatNumber(group.weight)} kg`,
                    color: "#F5C451",
                  });
                }
                if (estOneRm != null) {
                  metrics.push({
                    label: "Est. 1RM",
                    value: `${formatNumber(estOneRm)} kg`,
                    color: "#3FA9FF",
                  });
                }
                if (group.reps != null) {
                  metrics.push({
                    label: "Max reps",
                    value: formatNumber(group.reps),
                    color: "#DCEBFF",
                  });
                }
                if (group.distance != null) {
                  metrics.push({
                    label: "Max distance",
                    value: formatMetricValue("distance", group.distance),
                    color: "#B57BFF",
                  });
                }
                return (
                  <li
                    key={group.exerciseId}
                    className="border border-[#3FA9FF]/15 bg-[#05070F]/45 px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                      <span className="hunter-display text-[15px] leading-tight font-semibold text-[#DCEBFF]">
                        {group.exerciseName}
                      </span>
                      <span className="hunter-mono text-[11px] tracking-[0.14em] text-[#8FA9CC] uppercase">
                        {MUSCLE_LABELS[group.muscleGroup as keyof typeof MUSCLE_LABELS] ??
                          group.muscleGroup}{" "}
                        · {formatDate(group.date)}
                      </span>
                    </div>
                    {metrics.length > 0 ? (
                      <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2">
                        {metrics.map((metric) => (
                          <div
                            key={metric.label}
                            className="min-w-0 border-l border-[#3FA9FF]/25 pl-2"
                          >
                            <span className="hp-label block text-[11px]">{metric.label}</span>
                            <span
                              className="hunter-mono mt-0.5 block text-[13px] font-bold"
                              style={{
                                color: metric.color,
                                textShadow: `0 0 10px ${metric.color}33`,
                              }}
                            >
                              {metric.value}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="hunter-mono mt-2 text-[11px] text-[#8FA9CC]">
                        No weighted marks yet — bodyweight or timed sets only.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </SystemPanel>

        <SystemPanel
          eyebrow="History"
          title="Workout history"
          className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-3"
        >
          {data.history.length === 0 ? (
            <div>
              <p className="sys-msg text-[12px]" data-tone="cyan">
                [No records yet. Complete a workout to begin.]
              </p>
              <p className="hunter-mono mt-2 text-[11px] leading-relaxed text-[#8FA9CC]">
                Finished sessions are grouped by week with duration, volume and XP earned.
              </p>
              <Link href="/gym/log" className="hp-btn hp-btn-gold hp-btn-sm mt-3">
                Start workout
                <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              </Link>
            </div>
          ) : (
            <WorkoutHistory history={data.history} />
          )}
        </SystemPanel>

        <SystemPanel
          eyebrow="Collection"
          title="Titles"
          className="min-w-0 min-[1100px]:col-start-1 min-[1100px]:row-start-2"
        >
          <ul className="grid gap-2 sm:grid-cols-2">
            {data.titles.map((title) => {
              const active = title.title === data.activeTitle;
              return (
                <li
                  key={`${title.title}-${title.source}`}
                  data-active={active}
                  className="title-chip flex items-start justify-between gap-2 border border-[#F5C451]/35 bg-[#F5C451]/6 px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="hunter-display block truncate text-[13px] font-semibold text-[#F5C451]">
                      {title.title}
                    </span>
                    <span className="hunter-mono block text-[11px] uppercase tracking-[0.14em] text-[#8FA9CC]">
                      {title.source}
                      {title.unlockedAt ? ` · ${formatDate(title.unlockedAt.slice(0, 10))}` : ""}
                    </span>
                  </span>
                  {active ? (
                    <span className="hunter-mono shrink-0 border border-[#F5C451]/50 bg-[#F5C451]/12 px-1.5 py-0.5 text-[11px] tracking-[0.14em] text-[#F5C451] uppercase">
                      Active
                    </span>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="hunter-mono mt-3 text-[11px] text-[#8FA9CC]">
            Rank up and clear milestones to unlock more titles, then equip one in the Status window.
          </p>
        </SystemPanel>

        <SystemPanel
          eyebrow="Collection"
          title="Achievements"
          className="min-w-0 min-[1100px]:col-span-2 min-[1100px]:col-start-1 min-[1100px]:row-start-4"
        >
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {data.achievements.map(({ def, unlockedAt }) => {
              const Icon = ACHIEVEMENT_ICONS[def.icon] ?? Trophy;
              if (!unlockedAt) {
                return (
                  <li
                    key={def.key}
                    className="achv-card"
                    aria-label={`Locked achievement: ${def.hint}`}
                  >
                    <span className="achv-icon">
                      <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <p className="hunter-display text-[14px] font-semibold text-[#B7C8E0]">???</p>
                      <p className="achv-lock-glyph mt-2">◆ {def.hint}</p>
                    </div>
                  </li>
                );
              }
              return (
                <li key={def.key} className="achv-card achv-card-unlocked">
                  <span className="achv-icon">
                    <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="hunter-display text-[14px] font-semibold text-[#F5C451] drop-shadow-[0_0_10px_rgba(245,196,81,0.35)]">
                      {def.name}
                    </p>
                    <p className="hunter-mono mt-1 text-[11px] leading-relaxed text-[#DCEBFF]">
                      {def.description}
                    </p>
                    <p className="hunter-mono mt-1.5 text-[11px] tracking-[0.14em] text-[#8FA9CC] uppercase">
                      Unlocked {formatDate(unlockedAt.slice(0, 10))}
                      {def.title ? ` · Title: ${def.title}` : ""}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </SystemPanel>
      </div>
    </div>
  );
}
