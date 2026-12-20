import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { asc } from "drizzle-orm";
import { Activity, ListChecks, Sun } from "lucide-react";
import { EmptyState } from "@/components/lifeos/empty-state";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Section } from "@/components/lifeos/section";
import { Button } from "@/components/ui/button";
import {
  formatDateWithWeekday,
  isValidISODate,
  relativeDayLabel,
  todayISO,
} from "@/lib/dates";
import { db } from "@/server/db/client";
import { areas, goals } from "@/server/db/schema";
import { sortTasks } from "@/server/services/tasks";
import { getDailyPageData } from "@/server/services/daily";
import { QuickAddTask, TaskRow } from "@/components/planning/task-controls";
import { DailyQuickAdd, DateNav } from "@/components/planning/daily-nav";
import { HabitCheckins, Top3Editor, WinsPanel } from "@/components/planning/daily-plan";
import { JournalEditor, ReflectionPanel } from "@/components/planning/daily-reflection";
import { CalendarSection } from "@/components/platform/calendar-section";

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

  const today = todayISO();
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
    <Page>
      <PageHeader
        icon={Sun}
        title={formatDateWithWeekday(date)}
        description={`${relativeDayLabel(date, today)} · Plan the day, check in on habits and reflect.`}
        actions={<DateNav date={date} />}
      />

      <div className="mb-8">
        <DailyQuickAdd key={`quick-${date}`} date={date} />
      </div>

      <Section
        title="Top 3"
        description="Three things that would make today a win. Saved as you type."
      >
        <Top3Editor key={`top3-${date}`} date={date} initialItems={data.top3} />
      </Section>

      <CalendarSection date={date} />

      <Section
        title="Tasks"
        description={
          isToday
            ? "Due today. Check one off to award XP."
            : "Tasks due this day. Check one off to award XP."
        }
      >
        <div className="space-y-4">
          <QuickAddTask
            today={today}
            defaultDueDate={date}
            placeholder={isToday ? "Add a task for today, then press Enter" : "Add a task for this day, then press Enter"}
          />
          {data.tasks.length === 0 ? (
            <EmptyState
              icon={ListChecks}
              title="No tasks for this day."
              action={
                <Button asChild variant="outline" size="sm">
                  <Link href="/tasks?view=backlog">Open backlog</Link>
                </Button>
              }
            />
          ) : (
            <ul>
              {sortTasks(data.tasks).map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  goals={goalOptions}
                  areas={areaOptions}
                />
              ))}
            </ul>
          )}
          {isToday && data.overdue.length > 0 ? (
            <div className="pt-2">
              <h3 className="mb-1 text-[12px] font-medium text-text-muted">
                Still open from earlier
              </h3>
              <ul>
                {data.overdue.map((task) => (
                  <TaskRow
                    key={task.id}
                    task={task}
                    goals={goalOptions}
                    areas={areaOptions}
                  />
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      </Section>

      <Section
        title="Habits"
        description="Daily check-ins log straight into your trackers."
      >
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

      <Section title="Wins" description="Small and big wins worth remembering.">
        <WinsPanel
          key={`wins-${date}`}
          date={date}
          initialWins={data.wins.map((win) => ({ id: win.id, text: win.text }))}
        />
      </Section>

      <Section
        title="Mood & energy"
        description="A quick 1–5 check-in. Tap the selected value again to clear it."
      >
        <ReflectionPanel
          key={`reflection-${date}`}
          date={date}
          mood={data.entry?.mood ?? null}
          energy={data.entry?.energy ?? null}
        />
      </Section>

      <Section title="Journal" description="Markdown notes for the day. Saves as you type.">
        <JournalEditor key={`journal-${date}`} date={date} initialJournal={data.entry?.journal ?? ""} />
      </Section>
    </Page>
  );
}
