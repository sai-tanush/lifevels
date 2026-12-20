import {
  formatDate,
  formatMonth,
  isoWeekNumber,
  monthPeriod,
  quarterOf,
  quarterPeriod,
  todayISO,
  weekPeriod,
  yearOf,
  yearPeriod,
  type ISODate,
  type Period,
} from "@/lib/dates";
import type { GoalLevel } from "@/server/db/schema";

export const PLANNER_YEAR = 2027;

/** The year planning views centre on: 2027 until the calendar catches up, then the current year. */
export function plannerYear(today: ISODate = todayISO()): number {
  return Math.max(PLANNER_YEAR, yearOf(today));
}

export const GOAL_LEVEL_ORDER: GoalLevel[] = ["year", "quarter", "month", "week"];

export const GOAL_LEVEL_LABELS: Record<GoalLevel, string> = {
  year: "Year",
  quarter: "Quarter",
  month: "Month",
  week: "Week",
};

export const GOAL_LEVEL_RANK: Record<GoalLevel, number> = {
  year: 0,
  quarter: 1,
  month: 2,
  week: 3,
};

export function defaultPeriodForLevel(
  level: GoalLevel,
  anchor: ISODate = todayISO(),
): Period {
  switch (level) {
    case "year":
      return yearPeriod(yearOf(anchor));
    case "quarter":
      return quarterPeriod(yearOf(anchor), quarterOf(anchor) as 1 | 2 | 3 | 4);
    case "month":
      return monthPeriod(yearOf(anchor), Number(anchor.slice(5, 7)));
    case "week":
      return weekPeriod(anchor);
  }
}

export function goalPeriodLabel(level: GoalLevel, start: ISODate): string {
  switch (level) {
    case "year":
      return String(yearOf(start));
    case "quarter":
      return `Q${quarterOf(start)} ${yearOf(start)}`;
    case "month":
      return formatMonth(start.slice(0, 7));
    case "week":
      return `Week ${isoWeekNumber(start)}`;
  }
}

export function goalPeriodRange(start: ISODate, end: ISODate): string {
  return `${formatDate(start)} – ${formatDate(end)}`;
}

export function nextChildLevel(level: GoalLevel): GoalLevel | null {
  const index = GOAL_LEVEL_ORDER.indexOf(level);
  return GOAL_LEVEL_ORDER[index + 1] ?? null;
}
