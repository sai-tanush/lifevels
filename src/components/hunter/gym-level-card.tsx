import Link from "next/link";
import { ArrowRight, Swords } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Button } from "@/components/ui/button";
import { getGymDashboard } from "@/server/services/gym";
import { cn } from "@/lib/utils";

/** Dashboard "Gym" stat block, styled with Life OS tokens (not Hunter). */
export async function GymLevelCard() {
  const data = await getGymDashboard();
  const quest = data.quest;
  const questCleared = quest?.quest.status === "cleared";
  const questFailed = quest?.quest.status === "failed";
  const questTitle =
    quest && quest.quest.title.trim().toLowerCase() === "daily quest"
      ? "Strength Training"
      : quest?.quest.title;
  const formatXp = (value: number) => value.toLocaleString("en-IN");

  return (
    <Section
      title="Gym"
      description="Level, streak and today's quest."
      action={
        <Link
          href="/gym"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
        >
          Open Hunter System
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0">
            <p className="text-[18px] font-semibold leading-tight tracking-[-0.01em] text-text">
              Lv {data.player.level}{" "}
              <span className="font-normal text-text-muted" aria-hidden="true">
                ·
              </span>{" "}
              Rank {data.player.rank}
            </p>
            <p className="mt-1 text-[12px] text-text-muted">
              {data.player.title ? `${data.player.title} · ` : ""}
              <span className="tabular-nums">{formatXp(data.player.xpTotal)}</span> XP total
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-text-muted">
            <span>
              Streak{" "}
              <span className="font-medium tabular-nums text-text">
                {data.streak.current} day{data.streak.current === 1 ? "" : "s"}
              </span>
              {data.streak.best > 0 ? ` · best ${data.streak.best}` : ""}
            </span>
            <span>
              <span className="font-medium tabular-nums text-text">{data.week.sessions}</span>{" "}
              session{data.week.sessions === 1 ? "" : "s"} this week
            </span>
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
            <span>Level {data.player.level} progress</span>
            <span className="shrink-0 tabular-nums">
              {formatXp(data.player.xpInto)} / {formatXp(data.player.xpNext)} XP
            </span>
          </div>
          <ProgressBar
            value={data.player.xpInto}
            max={data.player.xpNext}
            hideLabel
            label={`Level ${data.player.level} progress`}
          />
        </div>

        {quest ? (
          <div>
            <div className="mb-1.5 flex items-baseline justify-between gap-3 text-[12px] text-text-muted">
              <span className="min-w-0 truncate">
                Today&apos;s quest · <span className="text-text">{questTitle}</span>
              </span>
              <span
                className={cn(
                  "shrink-0 tabular-nums",
                  questFailed && "text-danger",
                  questCleared && "text-success",
                  !questFailed && !questCleared && "text-text-muted",
                )}
              >
                {questFailed
                  ? `${quest.percent}% · Failed`
                  : questCleared
                    ? `${quest.percent}% · Cleared`
                    : `${quest.percent}%`}
              </span>
            </div>
            <ProgressBar
              value={quest.percent}
              max={100}
              hideLabel
              label="Today's quest progress"
              color={
                questFailed
                  ? "var(--danger)"
                  : questCleared
                    ? "var(--success)"
                    : undefined
              }
            />
          </div>
        ) : data.player.xpTotal === 0 ? (
          <EmptyState
            icon={Swords}
            title="No workouts logged yet."
            className="py-0"
            action={
              <Button asChild variant="outline" size="sm">
                <Link href="/gym/log">Log workout</Link>
              </Button>
            }
          />
        ) : (
          <p className="text-[12px] text-text-muted">No daily quest today.</p>
        )}
      </div>
    </Section>
  );
}
