import type { Metadata } from "next";
import Link from "next/link";
import { and, eq, gte, lt, lte } from "drizzle-orm";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { Button } from "@/components/ui/button";
import {
  addDays,
  daysInMonth,
  formatDateWithWeekday,
  formatInTimeZone,
  formatMonth,
  parseISODate,
  startOfDayTimestamp,
  todayISO,
} from "@/lib/dates";
import { cn } from "@/lib/utils";
import { db } from "@/server/db/client";
import {
  tasks as tasksTable,
  trackerLogs,
  wins as winsTable,
} from "@/server/db/schema";
import { plannerYear } from "@/components/planning/goal-periods";

export const metadata: Metadata = { title: "Calendar" };

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const DOT_COLORS = [
  "var(--bg-muted)",
  "color-mix(in srgb, var(--accent) 28%, var(--bg-muted))",
  "color-mix(in srgb, var(--accent) 48%, var(--bg-muted))",
  "color-mix(in srgb, var(--accent) 74%, var(--bg-muted))",
  "var(--accent)",
];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDate(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function levelFor(count: number): number {
  if (count <= 0) return 0;
  if (count === 1) return 1;
  if (count <= 3) return 2;
  if (count <= 6) return 3;
  return 4;
}

type CalendarSearchParams = { year?: string };

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<CalendarSearchParams>;
}) {
  const params = await searchParams;
  const today = todayISO();
  const parsedYear = Number(params.year);
  const year =
    Number.isInteger(parsedYear) && parsedYear >= 2020 && parsedYear <= 2100
      ? parsedYear
      : plannerYear(today);
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const startTs = new Date(startOfDayTimestamp(yearStart));
  const endTs = new Date(startOfDayTimestamp(addDays(yearEnd, 1)));

  const [doneTaskRows, winRows, logRows] = await Promise.all([
    db
      .select({ doneAt: tasksTable.doneAt })
      .from(tasksTable)
      .where(
        and(
          eq(tasksTable.status, "done"),
          gte(tasksTable.doneAt, startTs),
          lt(tasksTable.doneAt, endTs),
        ),
      ),
    db
      .select({ date: winsTable.date })
      .from(winsTable)
      .where(and(gte(winsTable.date, yearStart), lte(winsTable.date, yearEnd))),
    db
      .select({ date: trackerLogs.date })
      .from(trackerLogs)
      .where(and(gte(trackerLogs.date, yearStart), lte(trackerLogs.date, yearEnd))),
  ]);

  const activity = new Map<string, number>();
  const bump = (date: string) => {
    if (date < yearStart || date > yearEnd) return;
    activity.set(date, (activity.get(date) ?? 0) + 1);
  };

  let tasksDone = 0;
  for (const row of doneTaskRows) {
    if (!row.doneAt) continue;
    const date = formatInTimeZone(new Date(row.doneAt));
    if (date >= yearStart && date <= yearEnd) {
      tasksDone += 1;
      bump(date);
    }
  }
  for (const row of winRows) bump(row.date);
  for (const row of logRows) bump(row.date);

  const totalActivity = tasksDone + winRows.length + logRows.length;

  return (
    <Page>
      <PageHeader
        icon={CalendarDays}
        title="Calendar"
        description={`${year} at a glance. Each dot shades a day by completed tasks, wins and tracker logs — open any day to plan or reflect.`}
        actions={
          <div className="flex items-center gap-1.5">
            <Button asChild variant="outline" size="icon">
              <Link href={`/calendar?year=${year - 1}`} aria-label={`Previous year (${year - 1})`}>
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="icon">
              <Link href={`/calendar?year=${year + 1}`} aria-label={`Next year (${year + 1})`}>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
          </div>
        }
      />

      <div className="mb-8 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-[12.5px] text-text-muted">
          <span className="tabular-nums text-text">{totalActivity}</span>{" "}
          {totalActivity === 1 ? "entry" : "entries"} logged in {year} · {tasksDone} tasks done ·{" "}
          {winRows.length} wins · {logRows.length} logs
        </p>
        <div className="flex items-center gap-1.5 text-[11.5px] text-text-muted">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: DOT_COLORS[level] }}
              aria-hidden="true"
            />
          ))}
          <span>More</span>
        </div>
      </div>

      <div className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => {
          const monthLabel = formatMonth(`${year}-${pad2(month)}`, "long");
          const total = daysInMonth(year, month);
          const firstIso = isoDate(year, month, 1);
          const firstDow = parseISODate(firstIso).getUTCDay();
          const offset = (firstDow + 6) % 7;
          return (
            <section key={month} aria-label={monthLabel}>
              <h2 className="mb-2.5 text-[14px] font-semibold leading-snug text-text">
                {monthLabel}
              </h2>
              <div className="grid grid-cols-7 gap-y-0.5">
                {WEEKDAYS.map((weekday) => (
                  <span
                    key={weekday}
                    className="pb-1 text-center text-[10.5px] font-medium uppercase tracking-[0.04em] text-text-muted"
                    aria-hidden="true"
                  >
                    {weekday}
                  </span>
                ))}
                {Array.from({ length: offset }, (_, i) => (
                  <span key={`blank-${i}`} className="h-11" aria-hidden="true" />
                ))}
                {Array.from({ length: total }, (_, i) => {
                  const day = i + 1;
                  const date = isoDate(year, month, day);
                  const count = activity.get(date) ?? 0;
                  const level = levelFor(count);
                  const isToday = date === today;
                  return (
                    <Link
                      key={date}
                      href={`/daily/${date}`}
                      aria-label={`${formatDateWithWeekday(date)} · ${count} ${
                        count === 1 ? "entry" : "entries"
                      }`}
                      title={`${formatDateWithWeekday(date)} · ${count} ${
                        count === 1 ? "entry" : "entries"
                      }`}
                      className={cn(
                        "flex h-11 flex-col items-center justify-center gap-0.5 rounded-md border border-transparent text-[12px] tabular-nums transition-colors duration-150 ease-out hover:bg-bg-subtle",
                        isToday
                          ? "border-accent text-text"
                          : count > 0
                            ? "text-text"
                            : "text-text-muted/80",
                      )}
                    >
                      <span>{day}</span>
                      <span
                        className="h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: count > 0 ? DOT_COLORS[level] : "transparent",
                        }}
                        aria-hidden="true"
                      />
                    </Link>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </Page>
  );
}
