import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Dumbbell, Flame, Plus, ScrollText } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { getGymDashboard } from "@/server/services/gym";
import { STAT_META } from "@/server/gamification";
import { SystemPanel } from "@/components/hunter/system-panel";
import { RankBadge } from "@/components/hunter/rank-badge";
import { XPBar } from "@/components/hunter/xp-bar";
import { StatAllocator } from "@/components/hunter/stat-allocator";
import { HunterNameEditor } from "@/components/hunter/hunter-name-editor";
import { NotificationTrigger } from "@/components/hunter/system-provider";
import { formatNumber } from "@/components/hunter/format";
import type { StatKey } from "@/components/hunter/types";

export const metadata: Metadata = { title: "Status" };

function questLabel(title: string): string {
  return title.trim().toLowerCase() === "daily quest" ? "Strength Training" : title;
}

export default async function GymStatusPage() {
  const data = await getGymDashboard();
  const { player, streak, week, quest, dungeons, recent } = data;

  const volumeDungeon = dungeons.find((dungeon) =>
    dungeon.rows.some((row) => row.requirement.exercise === "Total Volume"),
  );
  const volumeTarget = volumeDungeon?.rows[0]?.target ?? 15_000;
  const hpMax = 7;
  const hpValue = Math.min(streak.current, hpMax);

  const fatigue =
    week.sessions >= 6
      ? { label: "Overloaded", pips: 4, color: "#FF4D5E" }
      : week.sessions >= 4
        ? { label: "Strained", pips: 3, color: "#F5C451" }
        : week.sessions >= 2
          ? { label: "Warmed", pips: 2, color: "#3FA9FF" }
          : week.sessions >= 1
            ? { label: "Fresh", pips: 1, color: "#4ADE80" }
            : { label: "Rested", pips: 0, color: "#8FA9CC" };

  const derived = player.derivedStats as Record<StatKey, number>;
  const allocated = player.allocatedStats as Record<StatKey, number>;

  const questRowsLeft = quest ? quest.rows.filter((row) => !row.done).length : 0;
  const notifications =
    quest && quest.quest.status === "active"
      ? [
          {
            title: "Daily Quest",
            message: `DAILY QUEST: ${questLabel(quest.quest.title)} is active. ${questRowsLeft} objective${questRowsLeft === 1 ? "" : "s"} remaining before midnight.`,
            tone: "info" as const,
          },
        ]
      : [];

  return (
    <div className="space-y-5">
      <NotificationTrigger items={notifications} onceKey={`${data.today}:status`} />

      <div className="grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
        <SystemPanel
          eyebrow="Status Window"
          title="Hunter Status"
          headerRight={<RankBadge rank={player.rank} size="lg" showTitle />}
        >
          <HunterNameEditor name={data.name} />
          <p className="hunter-mono mt-2 text-[11px] leading-relaxed text-[#8FA9CC]">
            {player.title} · {formatNumber(player.xpTotal)} total XP ·{" "}
            {data.trainedToday ? "Trained today" : "Not trained today"}
          </p>

          <div className="mt-5 space-y-4">
            <XPBar
              value={player.xpInto}
              max={player.xpNext}
              label={`Level ${player.level} → ${player.level + 1}`}
              valueLabel={`${formatNumber(player.xpInto)} / ${formatNumber(player.xpNext)} XP`}
              color="#F5C451"
              height={10}
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <XPBar
                  value={hpValue}
                  max={hpMax}
                  label="HP · Streak"
                  valueLabel={`${streak.current} / ${hpMax} days`}
                  color="#4ADE80"
                  height={10}
                />
                <p className="hunter-mono mt-1.5 text-[10px] text-[#8FA9CC]">
                  Best {streak.best}-day streak ·{" "}
                  {streak.activeToday ? "cleared today" : "clear today's quest to extend"}
                </p>
              </div>
              <div>
                <XPBar
                  value={week.volumeKg}
                  max={volumeTarget}
                  label="MP · Volume"
                  valueLabel={`${formatNumber(week.volumeKg)} / ${formatNumber(volumeTarget)} kg`}
                  color="#3FA9FF"
                  height={10}
                />
                <p className="hunter-mono mt-1.5 text-[10px] text-[#8FA9CC]">
                  {week.sessions} session{week.sessions === 1 ? "" : "s"} this week
                </p>
              </div>
            </div>

            <div className="hp-divider" />

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <span className="flex items-center gap-2">
                <Flame
                  className="h-4 w-4"
                  style={{ color: streak.current > 0 ? "#F5C451" : "#8FA9CC" }}
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span className="hunter-mono text-[11px] text-[#DCEBFF]">
                  Streak {streak.current} day{streak.current === 1 ? "" : "s"}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <span className="hp-label">Fatigue</span>
                <span className="flex gap-1" aria-hidden="true">
                  {[0, 1, 2, 3].map((index) => (
                    <span
                      key={index}
                      className="h-2 w-4 border"
                      style={{
                        borderColor: index < fatigue.pips ? fatigue.color : "rgba(63,169,255,0.22)",
                        backgroundColor:
                          index < fatigue.pips ? fatigue.color : "rgba(63,169,255,0.06)",
                        boxShadow:
                          index < fatigue.pips ? `0 0 8px ${fatigue.color}66` : undefined,
                      }}
                    />
                  ))}
                </span>
                <span className="hunter-mono text-[10.5px]" style={{ color: fatigue.color }}>
                  {fatigue.label}
                </span>
              </span>
            </div>

            <div className="border-l-2 border-[#3FA9FF]/50 bg-[#3FA9FF]/5 px-3 py-2">
              <p className="hunter-mono text-[10.5px] leading-relaxed text-[#8FA9CC]">
                <span className="text-[#5CB8FF]">[SYSTEM]</span>{" "}
                {quest?.quest.status === "cleared"
                  ? "Daily quest cleared. Bank the rest and recover."
                  : quest?.quest.status === "failed"
                    ? "Quest failed. Clear today's quest to exit the Penalty Zone."
                    : "Daily quest is active. Clear every objective before midnight to protect your streak."}
              </p>
            </div>
          </div>
        </SystemPanel>

        <SystemPanel eyebrow="Attributes" title="Stats">
          <StatAllocator
            derived={derived}
            allocated={allocated}
            available={data.statBudget.available}
            meta={STAT_META}
          />
        </SystemPanel>
      </div>

      <SystemPanel
        eyebrow="Daily Quest"
        title={quest ? `${questLabel(quest.quest.title)}` : "No quest today"}
        tone={quest?.quest.status === "failed" ? "danger" : quest?.quest.status === "cleared" ? "gold" : "cyan"}
        headerRight={
          <Link href="/gym/quest" className="hp-btn hp-btn-ghost !min-h-11">
            <ScrollText className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Open quest
          </Link>
        }
      >
        {quest ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className="hunter-mono text-[11px] uppercase tracking-[0.14em]"
                style={{
                  color:
                    quest.quest.status === "cleared"
                      ? "#4ADE80"
                      : quest.quest.status === "failed"
                        ? "#FF8A95"
                        : "#F5C451",
                }}
              >
                {quest.quest.status === "cleared"
                  ? "Quest cleared"
                  : quest.quest.status === "failed"
                    ? "Quest failed"
                    : "In progress"}
              </span>
              <span className="hunter-mono text-[11px] text-[#DCEBFF]">{quest.percent}%</span>
            </div>
            <XPBar
              value={quest.percent}
              max={100}
              hideLabels
              color={
                quest.quest.status === "cleared"
                  ? "#4ADE80"
                  : quest.quest.status === "failed"
                    ? "#FF4D5E"
                    : "#3FA9FF"
              }
              height={9}
              className="mt-2"
            />

            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {quest.rows.map((row) => (
                <li
                  key={row.index}
                  className="flex items-center justify-between gap-3 border border-[#3FA9FF]/15 bg-[#05070F]/45 px-3 py-2"
                >
                  <span className="hunter-mono min-w-0 truncate text-[12px] text-[#DCEBFF]">
                    {row.requirement.exercise}
                  </span>
                  <span
                    className="hunter-mono shrink-0 text-[11px]"
                    style={{ color: row.done ? "#4ADE80" : "#8FA9CC" }}
                  >
                    {formatNumber(row.current)} / {formatNumber(row.target)} {row.requirement.unit}
                  </span>
                </li>
              ))}
            </ul>

            <p className="hunter-mono mt-3 text-[10.5px] leading-relaxed text-[#8FA9CC]">
              Reward +{quest.quest.rewardXp} XP · Penalty −{quest.quest.penaltyXp} XP + Penalty
              Zone (streak reset)
            </p>
          </>
        ) : (
          <p className="hunter-mono text-[12px] text-[#8FA9CC]">
            No daily quest generated yet.{" "}
            <Link href="/gym/quest" className="text-[#3FA9FF] underline underline-offset-4">
              Open the quest board
            </Link>
            .
          </p>
        )}
      </SystemPanel>

      <SystemPanel
        eyebrow="Activity Log"
        title="Last workouts"
        headerRight={
          <Link href="/gym/log" className="hp-btn hp-btn-gold !min-h-11">
            <Plus className="h-4 w-4" strokeWidth={2.25} aria-hidden="true" />
            Log workout
          </Link>
        }
      >
        {recent.length === 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="hunter-mono text-[12px] text-[#8FA9CC]">
              No workouts logged yet. Start your first session to earn XP.
            </p>
            <Link href="/gym/log" className="hp-btn hp-btn-ghost !min-h-11">
              Start workout
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
            </Link>
          </div>
        ) : (
          <ul className="divide-y divide-[#3FA9FF]/12">
            {recent.map((workout) => (
              <li
                key={workout.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <Dumbbell className="h-4 w-4 shrink-0 text-[#3FA9FF]" strokeWidth={1.75} aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="hunter-display truncate text-[14px] font-semibold text-[#DCEBFF]">
                      {workout.type} · {formatDate(workout.date)}
                    </p>
                    <p className="hunter-mono text-[10.5px] text-[#8FA9CC]">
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
    </div>
  );
}
