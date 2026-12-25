import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc } from "drizzle-orm";
import { Activity, ListChecks, Sun } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import { formatDateWithWeekday, isValidISODate, relativeDayLabel, todayISO } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import { getAppSettings } from "@/server/settings";
import { areas, goals } from "@/server/db/schema";
import { sortTasks } from "@/server/services/tasks";
import { getDailyPageData } from "@/server/services/daily";
import { TaskCollection, TaskList } from "@/components/planning/task-controls";
import { DailyQuickAdd, DateNav } from "@/components/planning/daily-nav";
import { HabitCheckins, Top3Editor, WinsPanel } from "@/components/planning/daily-plan";
import { JournalEditor, ReflectionPanel } from "@/components/planning/daily-reflection";
import { CalendarSection } from "@/components/platform/calendar-section";
import { PageTour } from "@/components/onboarding/tours/page-tour";

type DailyPageParams = { date: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<DailyPageParams>;
}): Promise<Metadata> {
  const { date } = await params;
  return { title: isValidISODate(date) ? formatDateWithWeekday(date) : "Daily" };
}

export default async function DailyDatePage({ params }: { params: Promise<DailyPageParams> }) {
  const db = await getDb();
  const { date } = await params;
  if (!isValidISODate(date)) notFound();

  const [data, goalRows, areaRows] = await Promise.all([
    getDailyPageData(date),
    db
      .select({ id: goals.id, title: goals.title })
      .from(goals)
      .orderBy(asc(goals.sortOrder), asc(goals.periodStart)),
    db
      .select({ id: areas.id, name: areas.name, color: areas.color })
      .from(areas)
      .orderBy(asc(areas.sortOrder), asc(areas.name)),
  ]);

  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const isToday = date === today;
  const goalOptions = goalRows.map((goal) => ({ id: goal.id, title: goal.title }));
  const areaOptions = areaRows.map((area) => ({
    id: area.id,
    name: area.name,
    color: area.color,
  }));

  const habitItems = data.habits.map(({ tracker, log }) => ({
    id: tracker.id,
    name: tracker.name,
    kind: (tracker.kind === "bool" ? "bool" : "count") as "bool" | "count",
    unit: tracker.unit,
    targetValue: tracker.targetValue,
    value: log?.value ?? 0,
  }));

  return (
    <Page width="reading">
      <PageTour tourId="daily" />
      <header className="mb-6 grid grid-cols-1 gap-y-3 md:mb-8 md:grid-cols-[minmax(0,1fr)_auto] md:items-start md:gap-x-6">
        <div className="min-w-0">
          <Sun
            className="mb-2.5 h-6 w-6 text-text-muted md:h-7 md:w-7"
            strokeWidth={1.5}
            aria-hidden="true"
          />
          <h1 className="text-balance text-[30px] font-semibold leading-[1.15] tracking-[-0.02em] text-text">
            {formatDateWithWeekday(date)}
          </h1>
          <p className="mt-1.5 max-w-[600px] text-pretty text-[14px] leading-relaxed text-text-muted">
            {relativeDayLabel(date, today)} · Plan the day.
          </p>
        </div>
        <div
          className="rounded-lg border border-border bg-bg-subtle p-2 md:contents"
          data-tour="daily-quick-add"
        >
          <div className="md:col-start-2 md:row-start-1 md:flex md:justify-end">
            <DateNav
              date={date}
              today={today}
              className="w-full justify-between md:w-auto md:justify-start"
            />
          </div>
          <div className="mt-2 border-t border-border pt-2 md:col-span-2 md:row-start-2 md:mt-4 md:border-t-0 md:pt-0">
            <DailyQuickAdd
              key={`quick-${date}`}
              date={date}
              today={today}
              areas={areaOptions}
            />
          </div>
        </div>
      </header>

      <div data-tour="daily-top3">
        <Section title="Top 3" description="Three things worth doing today.">
          <Top3Editor key={`top3-${date}`} date={date} initialItems={data.top3} />
        </Section>
      </div>

      <CalendarSection date={date} />

      <Section title="Tasks" description={isToday ? "Due today." : "Due this day."}>
        <div className="space-y-4">
          <TaskCollection
            tasks={sortTasks(data.tasks)}
            goals={goalOptions}
            areas={areaOptions}
            quickAdd={{
              today,
              defaultDueDate: date,
              placeholder: "Add a task…",
              showHint: false,
            }}
            quickAddClassName="hidden md:block"
            emptyState={
              <EmptyState
                icon={ListChecks}
                title="No tasks for this day."
                action={
                  <Button asChild variant="outline" size="sm">
                    <Link href="/tasks?view=backlog">Open backlog</Link>
                  </Button>
                }
              />
            }
          />
          {isToday && data.overdue.length > 0 ? (
            <div className="pt-2">
              <h3 className="mb-1 text-[12px] font-medium text-text-muted">
                Still open from earlier
              </h3>
              <TaskList tasks={data.overdue} goals={goalOptions} areas={areaOptions} />
            </div>
          ) : null}
        </div>
      </Section>

      <div data-tour="daily-habits">
      <Section title="Habits" description="Daily check-ins.">
        {habitItems.length === 0 ? (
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
          <HabitCheckins key={`habits-${date}`} date={date} items={habitItems} />
        )}
      </Section>
      </div>

      <div data-tour="daily-wins">
      <Section title="Wins" description="Small and big wins.">
        <WinsPanel
          key={`wins-${date}`}
          date={date}
          initialWins={data.wins.map((win) => ({ id: win.id, text: win.text }))}
        />
      </Section>
      </div>

      <Section title="Mood & energy" description="A quick 1–5 check-in.">
        <ReflectionPanel
          key={`reflection-${date}`}
          date={date}
          mood={data.entry?.mood ?? null}
          energy={data.entry?.energy ?? null}
        />
      </Section>

      <Section title="Journal" description="Notes for the day.">
        <JournalEditor
          key={`journal-${date}`}
          date={date}
          initialJournal={data.entry?.journal ?? ""}
        />
      </Section>
    </Page>
  );
}
