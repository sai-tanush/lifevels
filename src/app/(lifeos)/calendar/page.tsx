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
  yearOf,
} from "@/lib/dates";
import { cn } from "@/lib/utils";
import { plannerYear } from "@/components/planning/goal-periods";
import { getDb } from "@/server/db/context";
import { tasks as tasksTable, trackerLogs, wins as winsTable } from "@/server/db/schema";

export const metadata: Metadata = { title: "Calendar" };

const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

const HEAT_ALPHA = [0, 8, 18, 32, 52];
const HEAT_COLORS = HEAT_ALPHA.map((alpha) =>
  alpha === 0 ? "transparent" : `color-mix(in srgb, var(--accent) ${alpha}%, transparent)`,
);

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
  const db = await getDb();
  const params = await searchParams;
  const today = todayISO();
  const currentYear = yearOf(today);
  const planningYear = plannerYear(today);
  const parsedYear = Number(params.year);
  const year =
    Number.isInteger(parsedYear) && parsedYear >= 2020 && parsedYear <= 2100
      ? parsedYear
      : currentYear;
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
        description="Your year, one square a day."
        actions={
          <div className="flex items-center gap-1.5">
            <Button asChild variant="outline" size="icon">
              <Link href={`/calendar?year=${year - 1}`} aria-label={`Previous year (${year - 1})`}>
                <ChevronLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
            <span className="inline-flex h-11 min-w-[48px] items-center justify-center text-[13px] font-medium tabular-nums text-text lg:h-8">
              {year}
            </span>
            <Button asChild variant="outline" size="icon">
              <Link href={`/calendar?year=${year + 1}`} aria-label={`Next year (${year + 1})`}>
                <ChevronRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </Link>
            </Button>
            {year !== planningYear ? (
              <Button asChild variant="ghost" size="sm" className="px-2 text-[12px]">
                <Link
                  href={`/calendar?year=${planningYear}`}
                  aria-label={`Jump to ${planningYear}`}
                >
                  {planningYear}
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {totalActivity === 0 ? (
          <p className="text-[12px] leading-relaxed text-text-muted">
            Nothing logged in {year} yet.
            {year === currentYear ? (
              <>
                {" "}
                <Link
                  href={`/daily/${today}`}
                  className="font-medium text-accent-text underline underline-offset-2 hover:text-accent-hover"
                >
                  Log today&apos;s first entry
                </Link>
                .
              </>
            ) : null}
          </p>
        ) : (
          <p className="text-[12px] text-text-muted">
            <span className="tabular-nums text-text">
              {totalActivity.toLocaleString("en-IN")}
            </span>{" "}
            {totalActivity === 1 ? "entry" : "entries"} · {tasksDone} task
            {tasksDone === 1 ? "" : "s"} done · {winRows.length} win
            {winRows.length === 1 ? "" : "s"} · {logRows.length} log
            {logRows.length === 1 ? "" : "s"} in {year}
          </p>
        )}
        <div className="flex items-center gap-1 text-[11px] text-text-muted">
          <span>Less</span>
          {[0, 1, 2, 3, 4].map((level) => (
            <span
              key={level}
              className={cn("h-2.5 w-2.5 rounded-[2px]", level === 0 && "border border-border")}
              style={level > 0 ? { backgroundColor: HEAT_COLORS[level] } : undefined}
              aria-hidden="true"
            />
          ))}
          <span>More</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-x-8 gap-y-8 lg:grid-cols-3">
        {Array.from({ length: 12 }, (_, index) => index + 1).map((month) => {
          const monthLabel = formatMonth(`${year}-${pad2(month)}`, "long");
          const total = daysInMonth(year, month);
          const firstIso = isoDate(year, month, 1);
          const firstDow = parseISODate(firstIso).getUTCDay();
          const offset = (firstDow + 6) % 7;
          let monthTotal = 0;
          for (let day = 1; day <= total; day += 1) {
            monthTotal += activity.get(isoDate(year, month, day)) ?? 0;
          }
          return (
            <section key={month} aria-label={monthLabel} className="min-w-0">
              <div className="sticky top-12 z-10 -mx-4 mb-2 flex items-baseline justify-between gap-2 bg-bg px-4 py-2 sm:static sm:mx-0 sm:mb-2.5 sm:bg-transparent sm:px-0 sm:py-0 lg:max-w-[248px]">
                <h2 className="text-[16px] font-semibold leading-snug tracking-[-0.02em] text-text">
                  {monthLabel}
                </h2>
                {monthTotal > 0 ? (
                  <span className="shrink-0 text-[11px] tabular-nums text-text-muted">
                    {monthTotal} {monthTotal === 1 ? "entry" : "entries"}
                  </span>
                ) : null}
              </div>
              <div className="grid grid-cols-7 gap-[3px] lg:max-w-[248px]">
                {WEEKDAYS.map((weekday) => (
                  <span
                    key={weekday}
                    className="pb-1 text-center text-[11px] font-medium uppercase tracking-[0.04em] text-text-muted"
                    aria-hidden="true"
                  >
                    {weekday}
                  </span>
                ))}
                {Array.from({ length: offset }, (_, i) => (
                  <span key={`blank-${i}`} className="aspect-square" aria-hidden="true" />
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
                        "relative flex aspect-square items-center justify-center rounded-md border text-[11px] tabular-nums transition-[filter,background-color,border-color] duration-150 ease-out focus-visible:outline-offset-1 md:text-[11px]",
                        count > 0
                          ? "border-transparent text-text hover:brightness-[0.97] dark:hover:brightness-110"
                          : "border-border bg-transparent text-text-muted hover:bg-bg-subtle",
                        isToday &&
                          "font-medium text-text ring-2 ring-accent ring-offset-1 ring-offset-bg",
                      )}
                      style={count > 0 ? { backgroundColor: HEAT_COLORS[level] } : undefined}
                    >
                      {day}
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
