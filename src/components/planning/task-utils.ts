import { addDays, addMonths, parseISODate, todayISO, type ISODate } from "@/lib/dates";
import type { TaskPriority } from "@/server/db/schema";

export const TASK_PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const TASK_PRIORITY_LABELS: Record<TaskPriority, string> = {
  urgent: "P1",
  high: "P2",
  medium: "P3",
  low: "P4",
};

export const TASK_PRIORITY_OPTIONS: Array<{ value: TaskPriority; label: string }> = [
  { value: "urgent", label: "P1 · Urgent" },
  { value: "high", label: "P2 · High" },
  { value: "medium", label: "P3 · Medium" },
  { value: "low", label: "P4 · Low" },
];

export const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const WEEKDAY_CODES = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"] as const;

export type RecurrenceRule =
  | { type: "daily" }
  | { type: "weekdays" }
  | { type: "weekly"; days: number[] }
  | { type: "monthly" };

export function parseRecurrence(rule: string | null | undefined): RecurrenceRule | null {
  if (!rule) return null;
  const value = rule.trim().toLowerCase();
  if (value === "daily" || value === "freq=daily") return { type: "daily" };
  if (value === "weekdays") return { type: "weekdays" };
  if (value === "monthly" || value === "freq=monthly") return { type: "monthly" };

  const weekly = /^(?:weekly:|freq=weekly;byday=)([a-z0-9,]+)$/.exec(value);
  if (weekly) {
    const days = weekly[1]
      .split(",")
      .map((part) => {
        const token = part.trim().toUpperCase();
        const index = WEEKDAY_CODES.indexOf(token as (typeof WEEKDAY_CODES)[number]);
        if (index >= 0) return index + 1;
        const numeric = Number(token);
        return numeric >= 1 && numeric <= 7 ? numeric : null;
      })
      .filter((day): day is number => day !== null);
    if (days.length > 0) {
      return { type: "weekly", days: [...new Set(days)].sort((a, b) => a - b) };
    }
  }
  return null;
}

export function formatRecurrence(rule: RecurrenceRule | null): string | null {
  if (!rule) return null;
  if (rule.type === "daily") return "Daily";
  if (rule.type === "weekdays") return "Weekdays";
  if (rule.type === "monthly") return "Monthly";
  return rule.days.map((day) => WEEKDAY_LABELS[day - 1]).join(", ");
}

export function serializeRecurrence(rule: RecurrenceRule | null): string {
  if (!rule) return "";
  if (rule.type === "daily") return "daily";
  if (rule.type === "weekdays") return "weekdays";
  if (rule.type === "monthly") return "monthly";
  return `weekly:${rule.days.map((day) => WEEKDAY_CODES[day - 1]).join(",")}`;
}

export function recurrenceFormState(rule: string | null | undefined): {
  kind: "none" | "daily" | "weekdays" | "weekly" | "monthly";
  days: number[];
} {
  const parsed = parseRecurrence(rule);
  if (!parsed) return { kind: "none", days: [] };
  if (parsed.type === "weekly") return { kind: "weekly", days: parsed.days };
  return { kind: parsed.type, days: [] };
}

function isoWeekday(date: ISODate): number {
  const day = parseISODate(date).getUTCDay();
  return day === 0 ? 7 : day;
}

export function nextOccurrenceDate(rule: RecurrenceRule, base: ISODate): ISODate {
  const today = todayISO();
  if (rule.type === "daily") {
    let date = addDays(base, 1);
    while (date < today) date = addDays(date, 1);
    return date;
  }
  if (rule.type === "weekdays") {
    let date = addDays(base, 1);
    while (isoWeekday(date) > 5 || date < today) date = addDays(date, 1);
    return date;
  }
  if (rule.type === "weekly") {
    const days = rule.days.length > 0 ? rule.days : [isoWeekday(base)];
    let date = addDays(base, 1);
    while (!days.includes(isoWeekday(date)) || date < today) date = addDays(date, 1);
    return date;
  }
  let date = addMonths(base, 1);
  while (date < today) date = addMonths(date, 1);
  return date;
}
