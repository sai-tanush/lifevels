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
import { formatDate } from "@/lib/dates";
import { MUSCLE_LABELS, getGymRecords } from "@/server/services/gym";
import { SystemPanel } from "@/components/hunter/system-panel";
import { RankBadge } from "@/components/hunter/rank-badge";
import { XPBar } from "@/components/hunter/xp-bar";
import { XPLevelChart, MuscleVolumeChart } from "@/components/hunter/records-charts";
import { formatMetricValue, formatNumber } from "@/components/hunter/format";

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
  const data = await getGymRecords();
  const { player, totals } = data;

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
    <div className="mx-auto max-w-[960px] space-y-6">
      <SystemPanel
        eyebrow="Records"
        title="Hunter Archive"
        headerRight={<RankBadge rank={player.rank} size="md" showTitle />}
      >
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "Level / Rank", value: `Lv ${player.level} · ${player.rank}` },
            { label: "Gym XP", value: formatNumber(totals.gymXp) },
            { label: "Workouts", value: formatNumber(totals.workouts) },
            { label: "Volume lifted", value: `${formatNumber(totals.volumeKg)} kg` },
          ].map((tile) => (
            <div
              key={tile.label}
              className="border border-[#3FA9FF]/18 bg-[#05070F]/50 px-3 py-2.5"
            >
              <span className="hp-label block text-[9.5px]">{tile.label}</span>
              <span className="hunter-mono mt-1 block text-[15px] font-bold text-[#DCEBFF]">
                {tile.value}
              </span>
            </div>
          ))}
        </div>
        <div className="mt-4">
          <XPBar
            value={player.xpInto}
            max={player.xpNext}
            label={`Level ${player.level} progress`}
            valueLabel={`${formatNumber(player.xpInto)} / ${formatNumber(player.xpNext)} XP`}
            color="#F5C451"
            height={9}
          />
        </div>
      </SystemPanel>

      <SystemPanel eyebrow="Personal Records" title="Best lifts & marks">
        {prGroups.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="hunter-mono text-[12px] text-[#8FA9CC]">
              No personal records yet. Log your first set to set a baseline.
            </p>
            <Link href="/gym/log" className="hp-btn hp-btn-ghost">
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
              Log workout
            </Link>
          </div>
        ) : (
          <ul className="space-y-2">
            {prGroups.map((group) => {
              const estOneRm =
                group.oneRm ??
                (group.weight != null &&
                group.weight > 0 &&
                group.reps != null &&
                group.reps > 0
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
                    <span className="hunter-mono text-[9.5px] tracking-[0.1em] text-[#8FA9CC] uppercase">
                      {MUSCLE_LABELS[group.muscleGroup as keyof typeof MUSCLE_LABELS] ??
                        group.muscleGroup}{" "}
                      · {formatDate(group.date)}
                    </span>
                  </div>
                  {metrics.length > 0 ? (
                    <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2 sm:flex sm:flex-wrap">
                      {metrics.map((metric) => (
                        <div
                          key={metric.label}
                          className="min-w-0 border-l border-[#3FA9FF]/25 pl-2 sm:min-w-[108px] sm:flex-1"
                        >
                          <span className="hp-label block text-[9px]">{metric.label}</span>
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
                    <p className="hunter-mono mt-2 text-[10px] text-[#8FA9CC]/80">
                      No weighted marks yet — bodyweight or timed sets only.
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </SystemPanel>

      <div className="grid gap-5 lg:grid-cols-2">
        <SystemPanel eyebrow="Progress" title="XP & level over time">
          <p className="hunter-mono mb-3 text-[10.5px] text-[#8FA9CC]">
            Last 30 days · total gym XP (cyan) and level (gold)
          </p>
          {data.xpSeries.length === 0 ? (
            <p className="hunter-mono py-8 text-center text-[11.5px] text-[#8FA9CC]">
              Log a workout to start charting XP and level progress.
            </p>
          ) : (
            <XPLevelChart data={data.xpSeries} />
          )}
        </SystemPanel>
        <SystemPanel eyebrow="Training" title="Volume per muscle group">
          <p className="hunter-mono mb-3 text-[10.5px] text-[#8FA9CC]">
            {formatNumber(totals.volumeKg)} kg lifted all-time across logged sets
          </p>
          {data.muscleVolume.length === 0 ? (
            <p className="hunter-mono py-8 text-center text-[11.5px] text-[#8FA9CC]">
              No sets logged yet. Volume by muscle group appears here after your first session.
            </p>
          ) : (
            <MuscleVolumeChart data={data.muscleVolume} />
          )}
        </SystemPanel>
      </div>

      <SystemPanel eyebrow="History" title="Workout history">
        {data.history.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="hunter-mono text-[12px] text-[#8FA9CC]">
              No finished workouts yet.
            </p>
            <Link href="/gym/log" className="hp-btn hp-btn-gold">
              Start workout
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-[#3FA9FF]/12">
            {data.history.map((workout) => (
              <li
                key={workout.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Dumbbell
                    className="h-4 w-4 shrink-0 text-[#3FA9FF]"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="hunter-display truncate text-[13.5px] font-semibold text-[#DCEBFF]">
                      {workout.type} · {formatDate(workout.date)}
                    </p>
                    <p className="hunter-mono text-[10px] text-[#8FA9CC]">
                      {workout.durationMin ?? 0} min · {workout.setCount} set
                      {workout.setCount === 1 ? "" : "s"} · {formatNumber(workout.volumeKg)} kg
                    </p>
                  </div>
                </div>
                <span className="hunter-mono shrink-0 text-[11px] font-bold text-[#F5C451]">
                  +{workout.xpAwarded} XP
                </span>
              </li>
            ))}
          </ul>
        )}
      </SystemPanel>

      <SystemPanel eyebrow="Collection" title="Titles">
        <ul className="flex flex-wrap gap-2">
          {data.titles.map((title) => (
            <li
              key={`${title.title}-${title.source}`}
              className="border border-[#F5C451]/35 bg-[#F5C451]/6 px-3 py-2"
            >
              <span className="hunter-display block text-[13px] font-semibold text-[#F5C451]">
                {title.title}
              </span>
              <span className="hunter-mono block text-[9.5px] uppercase tracking-[0.1em] text-[#8FA9CC]">
                {title.source}
              </span>
            </li>
          ))}
        </ul>
        <p className="hunter-mono mt-3 text-[10.5px] text-[#8FA9CC]">
          Rank up and clear milestones to earn more titles.
        </p>
      </SystemPanel>

      <SystemPanel eyebrow="Collection" title="Achievements">
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {data.achievements.map(({ def, unlockedAt }) => {
            const Icon = ACHIEVEMENT_ICONS[def.icon] ?? Trophy;
            if (!unlockedAt) {
              return (
                <li key={def.key} className="achv-card" aria-label="Locked achievement">
                  <span className="achv-icon">
                    <Lock className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="hunter-display text-[14px] font-semibold text-[#8FA9CC]">???</p>
                    <p className="hunter-mono mt-1 text-[10px] leading-relaxed text-[#8FA9CC]/75">
                      Locked achievement
                    </p>
                    <p className="achv-lock-glyph mt-1.5">◆ Locked</p>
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
                  <p className="hunter-mono mt-1 text-[10px] leading-relaxed text-[#DCEBFF]">
                    {def.description}
                  </p>
                  <p className="hunter-mono mt-1.5 text-[9px] tracking-[0.1em] text-[#8FA9CC] uppercase">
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
  );
}
