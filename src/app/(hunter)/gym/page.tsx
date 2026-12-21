import type { Metadata } from "next";
import Link from "next/link";
import { Check, Dumbbell, Plus, ScrollText } from "lucide-react";
import { formatDate } from "@/lib/dates";
import { getGymDashboard } from "@/server/services/gym";
import { STAT_META, getHunterTitles } from "@/server/gamification";
import { SystemPanel } from "@/components/hunter/system-panel";
import { RankBadge } from "@/components/hunter/rank-badge";
import { XPBar } from "@/components/hunter/xp-bar";
import { StatAllocator } from "@/components/hunter/stat-allocator";
import { HunterNameEditor } from "@/components/hunter/hunter-name-editor";
import { TitlePicker } from "@/components/hunter/title-picker";
import { NotificationTrigger } from "@/components/hunter/system-provider";
import { formatNumber } from "@/components/hunter/format";
import { CountUp } from "@/components/hunter/count-up";
import { questNoticeForState, questNoticeKey } from "@/components/hunter/notices";
import { HUNTER_NAME_KEY, getSettingValue } from "@/server/gamification/hunterSettings";
import { PageTour } from "@/components/onboarding/tours/page-tour";
import type { StatKey } from "@/components/hunter/types";

export const metadata: Metadata = { title: "Status" };

function questLabel(title: string): string {
  return title.trim().toLowerCase() === "daily quest" ? "Strength Training" : title;
}

export default async function GymStatusPage() {
  const data = await getGymDashboard();
  const titleState = await getHunterTitles();
  const rawName = await getSettingValue(HUNTER_NAME_KEY);
  const nameIsSet = Boolean(rawName?.trim());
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
      ? [questNoticeForState(quest.quest.title, "active", { remaining: questRowsLeft })]
      : [];

  const questStatus = quest?.quest.status ?? null;
  const statusMessage =
    questStatus === "cleared"
      ? "[Daily Quest cleared. Streak protected.]"
      : questStatus === "failed"
        ? "[WARNING: Daily Quest failed. Clear today's quest to exit the Penalty Zone.]"
        : questStatus === "active"
          ? "[Daily Quest active. Clear every objective before midnight to protect your streak.]"
          : "[No Daily Quest generated yet. Open the quest board to get started.]";

  return (
    <div className="w-full">
      <PageTour tourId="gym" />
      <h1 className="sr-only">Status</h1>
      <NotificationTrigger
        items={notifications}
        onceKey={quest ? questNoticeKey(data.today, quest.quest.status) : undefined}
      />

      <div className="grid gap-6 min-[1100px]:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)] min-[1100px]:items-start">
        <SystemPanel
          data-tour="gym-status"
          eyebrow="Status Window"
          title="Status"
          className="status-window min-w-0 min-[1100px]:col-start-1 min-[1100px]:row-start-1 min-[1100px]:row-span-2"
        >
          <div className="status-body">
            <div className="status-identity">
              <div className="status-fields">
                <div className="status-field">
                  <span className="status-field-label">Name</span>
                  <div className="status-field-value">
                    <HunterNameEditor name={data.name} unset={!nameIsSet} />
                  </div>
                </div>
                <div className="status-field">
                  <span className="status-field-label">Job</span>
                  <span className="status-field-value">Player</span>
                </div>
                <div className="status-field">
                  <span className="status-field-label">Title</span>
                  <div className="status-field-value">
                    <TitlePicker options={titleState.options} active={titleState.active} />
                  </div>
                </div>
              </div>
            </div>

            <hr className="hp-divider status-rule my-4 md:my-5" />

            <div className="status-main">
              <div className="status-level">
                <span className="status-level-label">Level</span>
                <span className="status-level-num">
                  <span className="sr-only">Level </span>
                  <span aria-hidden="true">
                    <CountUp value={player.level} duration={220} />
                  </span>
                </span>
                <div className="status-level-rank">
                  <RankBadge rank={player.rank} size="md" showTitle />
                </div>
                <XPBar
                  value={player.xpInto}
                  max={player.xpNext}
                  label="XP"
                  valueLabel={
                    <>
                      <CountUp value={player.xpInto} /> / {formatNumber(player.xpNext)}
                    </>
                  }
                  color="#F5C451"
                  height={7}
                  className="mt-1 w-full"
                />
                <p className="hunter-mono text-[11px] tracking-[0.14em] text-[#8FA9CC] uppercase">
                  {data.trainedToday ? "Trained today" : "Not trained today"} ·{" "}
                  <CountUp value={player.xpTotal} /> total XP
                </p>
              </div>

              <div className="status-vitals">
                <div>
                  <XPBar
                    value={hpValue}
                    max={hpMax}
                    label="HP"
                    valueLabel={
                      <>
                        <CountUp value={hpValue} />/{hpMax} streak days
                      </>
                    }
                    color="#FF4D5E"
                    height={11}
                  />
                  <p className="hunter-mono mt-1.5 text-[11px] text-[#8FA9CC]">
                    {streak.best > 0 ? `Best ${streak.best}-day streak · ` : "No streak yet · "}
                    {streak.activeToday
                      ? "cleared today"
                      : "clear today's Daily Quest to start one"}
                  </p>
                </div>
                <div>
                  <XPBar
                    value={week.volumeKg}
                    max={volumeTarget}
                    label="MP"
                    valueLabel={
                      <>
                        <CountUp value={week.volumeKg} />/{formatNumber(volumeTarget)} kg weekly
                        volume
                      </>
                    }
                    color="#3FA9FF"
                    height={11}
                  />
                  <p className="hunter-mono mt-1.5 text-[11px] text-[#8FA9CC]">
                    {week.sessions === 0
                      ? "No sessions yet this week"
                      : `${week.sessions} session${week.sessions === 1 ? "" : "s"} this week`}
                  </p>
                </div>

                <div className="status-fatigue">
                  <span className="hp-label">Fatigue</span>
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="status-fatigue-pips" aria-hidden="true">
                      {[0, 1, 2, 3].map((index) => (
                        <span
                          key={index}
                          className="status-fatigue-pip"
                          style={{
                            borderColor:
                              index < fatigue.pips ? fatigue.color : "rgba(63,169,255,0.22)",
                            backgroundColor:
                              index < fatigue.pips ? fatigue.color : "rgba(63,169,255,0.06)",
                            boxShadow:
                              index < fatigue.pips ? `0 0 8px ${fatigue.color}88` : undefined,
                          }}
                        />
                      ))}
                    </span>
                    <span
                      className="hunter-mono text-[11px] font-bold tracking-[0.14em] uppercase"
                      style={{
                        color: fatigue.color,
                        textShadow: `0 0 10px ${fatigue.color}55`,
                      }}
                    >
                      {fatigue.label}
                    </span>
                  </span>
                </div>
              </div>
            </div>

            <hr className="hp-divider status-rule my-4 md:my-5" />

            <div className="status-attrs">
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
                <span className="sys-section-label flex-1">Attributes</span>
              </div>
              <StatAllocator
                derived={derived}
                allocated={allocated}
                available={data.statBudget.available}
                meta={STAT_META}
              />
            </div>

            <hr className="hp-divider status-rule my-4 md:my-5" />

            <p className="hunter-mono status-system text-[11px] leading-relaxed text-[#A9C1E2]">
              {statusMessage}
            </p>
          </div>
        </SystemPanel>

        <SystemPanel
          data-tour="gym-quest"
          eyebrow="Daily Quest"
          title={quest ? `Daily Quest: ${questLabel(quest.quest.title)}` : "No Daily Quest today"}
          tone={
            questStatus === "failed" ? "danger" : questStatus === "cleared" ? "gold" : "default"
          }
          pulse={questStatus === "failed"}
          shimmer={questStatus === "cleared"}
          className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-1"
          headerRight={
            <Link href="/gym/quest" className="hp-btn hp-btn-ghost hp-btn-sm">
              <ScrollText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Open quest
            </Link>
          }
        >
          {quest ? (
            <>
              <p
                className="sys-msg mb-3"
                data-tone={
                  questStatus === "cleared" ? "gold" : questStatus === "failed" ? "danger" : "cyan"
                }
              >
                {questStatus === "cleared"
                  ? "[You have completed the Daily Quest.]"
                  : questStatus === "failed"
                    ? "[WARNING: Failing the Daily Quest will result in a penalty.]"
                    : `[Daily Quest: ${questLabel(quest.quest.title)} has arrived.]`}
              </p>

              <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                <span
                  className="hunter-mono text-[11px] tracking-[0.14em] uppercase"
                  style={{
                    color:
                      questStatus === "cleared"
                        ? "#F5C451"
                        : questStatus === "failed"
                          ? "#FF8A95"
                          : "#7CC7FF",
                  }}
                >
                  {questStatus === "cleared"
                    ? "Cleared"
                    : questStatus === "failed"
                      ? "Failed"
                      : "In progress"}
                </span>
                <span className="hunter-mono text-[11px] text-[#DCEBFF]">
                  <CountUp value={quest.percent} suffix="%" />
                </span>
              </div>
              <XPBar
                value={quest.percent}
                max={100}
                hideLabels
                color={
                  questStatus === "cleared"
                    ? "#F5C451"
                    : questStatus === "failed"
                      ? "#FF4D5E"
                      : "#3FA9FF"
                }
                height={9}
              />

              <ul className="goal-list mt-3">
                {quest.rows.map((row) => (
                  <li key={row.index} data-done={row.done} className="goal-row !py-2">
                    <div className="goal-head">
                      <span className="goal-check" data-done={row.done} aria-hidden="true">
                        <Check className="h-3 w-3" strokeWidth={2.5} />
                      </span>
                      <span className="goal-name">{row.requirement.exercise}</span>
                      <span className="goal-dots" aria-hidden="true" />
                      <span className="goal-value" data-done={row.done}>
                        [<CountUp value={row.current} />/{formatNumber(row.target)}]
                      </span>
                    </div>
                  </li>
                ))}
              </ul>

              <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                <p className="hunter-mono text-[11px] text-[#8FA9CC]">
                  {questStatus === "cleared"
                    ? `Reward +${quest.quest.rewardXp} XP banked · Streak protected`
                    : questStatus === "failed"
                      ? `Penalty −${quest.quest.penaltyXp} XP · Clear today's quest to exit the Penalty Zone`
                      : `Reward +${quest.quest.rewardXp} XP · Penalty −${quest.quest.penaltyXp} XP + Penalty Zone`}
                </p>
              </div>
            </>
          ) : (
            <p className="hunter-mono text-[12px] text-[#8FA9CC]">
              No Daily Quest generated yet.{" "}
              <Link href="/gym/quest" className="text-[#3FA9FF] underline underline-offset-4">
                Open the quest board
              </Link>
              .
            </p>
          )}
        </SystemPanel>

        <SystemPanel
          data-tour="gym-activity"
          eyebrow="Activity Log"
          title="Last Workouts"
          className="min-w-0 min-[1100px]:col-start-2 min-[1100px]:row-start-2"
          headerRight={
            <Link href="/gym/log" className="hp-btn hp-btn-gold hp-btn-sm" data-tour="gym-log">
              <Plus className="h-3.5 w-3.5" strokeWidth={2.25} aria-hidden="true" />
              Log workout
            </Link>
          }
        >
          {recent.length === 0 ? (
            <p className="hunter-mono text-[12px] leading-relaxed text-[#8FA9CC]">
              No workouts logged yet. Start your first session to earn XP and fill today&apos;s
              quest.
            </p>
          ) : (
            <ul className="divide-y divide-[#3FA9FF]/12">
              {recent.map((workout) => (
                <li
                  key={workout.id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3 first:pt-0 last:pb-0"
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <Dumbbell
                      className="h-4 w-4 shrink-0 text-[#3FA9FF]"
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
                    <div className="min-w-0">
                      <p className="hunter-display truncate text-[14px] font-semibold text-[#DCEBFF]">
                        {workout.type} · {formatDate(workout.date)}
                      </p>
                      <p className="hunter-mono text-[11px] text-[#8FA9CC]">
                        {workout.durationMin ?? 0} min · {workout.setCount} set
                        {workout.setCount === 1 ? "" : "s"} ·{" "}
                        {workout.volumeKg > 0
                          ? `${formatNumber(workout.volumeKg)} kg`
                          : "bodyweight"}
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
    </div>
  );
}
