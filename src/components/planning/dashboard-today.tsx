import Link from "next/link";
import { ArrowRight, Check, Sun } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { formatDateWithWeekday, todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { getDailyPageData } from "@/server/services/daily";
import { TASK_PRIORITY_LABELS } from "@/components/planning/task-utils";

function formatNum(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
}

export async function DashboardToday() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const data = await getDailyPageData(today);

  const top3 = data.top3.filter((item) => item.trim().length > 0);
  const openTasks = data.tasks
    .filter((task) => task.status !== "done" && task.status !== "cancelled")
    .slice(0, 4);
  const habits = data.habits;
  const hasContent = top3.length > 0 || openTasks.length > 0 || habits.length > 0;

  return (
    <Section
      title="Today"
      description={formatDateWithWeekday(today)}
      action={
        <Link
          href="/daily"
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted transition-colors duration-150 ease-out hover:text-text"
        >
          Open today
          <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </Link>
      }
    >
      {!hasContent ? (
        <EmptyState
          icon={Sun}
          title="Nothing planned for today."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/daily">Plan today</Link>
            </Button>
          }
        />
      ) : (
        <div className="space-y-5">
          {top3.length > 0 ? (
            <div>
              <h3 className="mb-1.5 text-[12px] font-medium text-text-muted">Top 3</h3>
              <ol className="space-y-1.5">
                {top3.map((item, index) => (
                  <li key={index} className="flex items-start gap-3 text-[14px] text-text">
                    <span className="mt-0.5 shrink-0 font-mono text-[11px] tabular-nums text-text-muted">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <div
            className={cn(
              "grid gap-5",
              openTasks.length > 0 && habits.length > 0 && "sm:grid-cols-2",
            )}
          >
            {openTasks.length > 0 ? (
              <div>
                <h3 className="mb-1 text-[12px] font-medium text-text-muted">Tasks due</h3>
                <ul className="divide-y divide-border/70">
                  {openTasks.map((task) => (
                    <li key={task.id} className="flex items-center gap-2.5 py-2 text-[13.5px]">
                      <span
                        className="h-4 w-4 shrink-0 rounded-full border border-border"
                        aria-hidden="true"
                      />
                      <span className="min-w-0 flex-1 truncate text-text">{task.title}</span>
                      {task.priority !== "medium" ? (
                        <span className="shrink-0 text-[11px] text-text-muted">
                          {TASK_PRIORITY_LABELS[task.priority]}
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {habits.length > 0 ? (
              <div>
                <h3 className="mb-1 text-[12px] font-medium text-text-muted">Habits</h3>
                <ul className="divide-y divide-border/70">
                  {habits.map(({ tracker, log }) => {
                    const value = log?.value ?? 0;
                    const done = value > 0;
                    const detail =
                      tracker.kind === "count"
                        ? tracker.targetValue
                          ? `${formatNum(value)} / ${formatNum(tracker.targetValue)}${
                              tracker.unit ? ` ${tracker.unit}` : ""
                            }`
                          : `${formatNum(value)}${tracker.unit ? ` ${tracker.unit}` : ""}`
                        : done
                          ? "Done"
                          : "Not yet";
                    return (
                      <li
                        key={tracker.id}
                        className="flex items-center justify-between gap-3 py-2 text-[13.5px]"
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span
                            className={cn(
                              "flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
                              done ? "border-accent bg-accent text-white" : "border-border",
                            )}
                            aria-hidden="true"
                          >
                            {done ? (
                              <Check className="h-2.5 w-2.5" strokeWidth={3} />
                            ) : null}
                          </span>
                          <span className="truncate text-text">{tracker.name}</span>
                        </span>
                        <span className="shrink-0 text-[11.5px] tabular-nums text-text-muted">
                          {detail}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
          </div>
        </div>
      )}
    </Section>
  );
}
