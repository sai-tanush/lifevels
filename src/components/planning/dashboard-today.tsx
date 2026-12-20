import Link from "next/link";
import { ArrowRight, Check, Sun } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { formatDateWithWeekday, todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { getDailyPageData } from "@/server/services/daily";
import { TASK_PRIORITY_LABELS } from "@/components/planning/task-utils";

export async function DashboardToday() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const data = await getDailyPageData(today);

  const top3 = data.top3.filter((item) => item.trim().length > 0);
  const openTasks = data.tasks
    .filter((task) => task.status !== "done" && task.status !== "cancelled")
    .slice(0, 4);
  const hasContent = top3.length > 0 || openTasks.length > 0;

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
          title="Nothing planned yet."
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

          <div>
            <h3 className="mb-1 text-[12px] font-medium text-text-muted">Tasks due</h3>
            {openTasks.length > 0 ? (
              <ul className="divide-y divide-border/70">
                {openTasks.map((task) => (
                  <li key={task.id} className="flex items-center gap-2.5 py-2 text-[14px]">
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-border"
                      aria-hidden="true"
                    />
                    <span className="line-clamp-2 min-w-0 flex-1 break-words text-text">{task.title}</span>
                    {task.priority !== "medium" ? (
                      <span className="shrink-0 text-[11px] text-text-muted">
                        {TASK_PRIORITY_LABELS[task.priority]}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="flex items-center gap-2 py-1 text-[13px] text-text-muted">
                <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                No tasks due today.
              </p>
            )}
          </div>
        </div>
      )}
    </Section>
  );
}
