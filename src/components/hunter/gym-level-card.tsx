import Link from "next/link";
import { ArrowRight, Swords } from "lucide-react";
import { Section } from "@/components/lifeos/section";
import { StatTile } from "@/components/lifeos/stat-tile";
import { ProgressBar } from "@/components/lifeos/progress-bar";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Button } from "@/components/ui/button";
import { getGymDashboard } from "@/server/services/gym";
import { cn } from "@/lib/utils";

/** Dashboard "Gym level" card, styled with Life OS tokens (not Hunter). */
export async function GymLevelCard() {
  const data = await getGymDashboard();
  const quest = data.quest;
  const questCleared = quest?.quest.status === "cleared";
  const questFailed = quest?.quest.status === "failed";
  const questTitle =
    quest && quest.quest.title.trim().toLowerCase() === "daily quest"
      ? "Strength Training"
      : quest?.quest.title;

  return (
    <Section
      title="Gym"
      description="Hunter System level, streak and today's quest."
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
      <div className="grid gap-6 sm:grid-cols-[minmax(0,200px)_minmax(0,1fr)] sm:items-start">
        <StatTile
          label="Gym level"
          value={`Lv ${data.player.level} · Rank ${data.player.rank}`}
          hint={`${data.player.xpTotal.toLocaleString("en-IN")} XP · ${data.player.title}`}
        />
        <div className="space-y-4">
          <ProgressBar
            value={data.player.xpInto}
            max={data.player.xpNext}
            label={`Level ${data.player.level} progress`}
            valueLabel={`${data.player.xpInto.toLocaleString("en-IN")} / ${data.player.xpNext.toLocaleString("en-IN")} XP`}
          />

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

          {quest ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                <span className="text-[12px] text-text-muted">
                  Today&apos;s quest: <span className="text-text">{questTitle}</span>
                </span>
                <span
                  className={cn(
                    "shrink-0 text-[12px] tabular-nums",
                    questFailed && "text-danger",
                    questCleared && "text-success",
                    !questFailed && !questCleared && "text-text-muted",
                  )}
                >
                  {questFailed ? "Failed" : questCleared ? "Cleared" : `${quest.percent}%`}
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
      </div>
    </Section>
  );
}
