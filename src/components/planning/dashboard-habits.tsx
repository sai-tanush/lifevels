import Link from "next/link";
import { Activity, ArrowRight, Check } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { getDailyPageData } from "@/server/services/daily";

function formatNum(value: number): string {
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(value);
}

export async function DashboardHabits() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const data = await getDailyPageData(today);
  const habits = data.habits;
  const doneCount = habits.filter(({ log }) => (log?.value ?? 0) > 0).length;

  return (
    <Section
      title="Habits"
      description={
        habits.length > 0
          ? `${doneCount} of ${habits.length} checked in today.`
          : "Daily check-ins from your trackers."
      }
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
      {habits.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No daily habits yet."
          action={
            <Button asChild variant="outline" size="sm">
              <Link href="/hobbies">Open hobbies</Link>
            </Button>
          }
        />
      ) : (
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
                    {done ? <Check className="h-2.5 w-2.5" strokeWidth={3} /> : null}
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
      )}
    </Section>
  );
}
