import {
  addDays,
  daysInMonth,
  isValidISODate,
  parseISODate,
  type ISODate,
} from "@/lib/dates";
import { ToolError } from "./errors";
import type { ToolContext } from "./registry";
import { findRelativeDayMentions, type RelativeDayResolution } from "./normalize";

const RELATIVE_DAYS: Record<string, number> = {
  today: 0,
  now: 0,
  tomorrow: 1,
  tmrw: 1,
  tom: 1,
  yesterday: -1,
  yday: -1,
  "day after tomorrow": 2,
  "day before yesterday": -2,
};

const WEEKDAYS: Record<string, number> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  tues: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  thur: 4,
  thurs: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function weekdayOf(date: ISODate): number {
  return parseISODate(date).getUTCDay();
}

function lastDayOfMonth(date: ISODate): ISODate {
  const [year, month] = date.split("-").map(Number);
  const day = daysInMonth(year, month);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const zero = year * 12 + (month - 1) + delta;
  return { year: Math.floor(zero / 12), month: (zero % 12) + 1 };
}

function iso(year: number, month: number, day: number): ISODate {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function nextWeekday(date: ISODate, target: number, strictlyFuture: boolean): ISODate {
  const current = weekdayOf(date);
  let delta = (target - current + 7) % 7;
  if (delta === 0 && strictlyFuture) delta = 7;
  if (delta === 0 && !strictlyFuture) delta = 0;
  return addDays(date, delta);
}

function previousWeekday(date: ISODate, target: number): ISODate {
  const current = weekdayOf(date);
  const delta = (current - target + 7) % 7 || 7;
  return addDays(date, -delta);
}

/**
 * Resolves spoken/written date phrases against a pinned local date.
 * Returns null when the phrase is not a date this helper understands.
 */
export function resolveDateExpression(
  value: string | null | undefined,
  today: ISODate,
): ISODate | null {
  if (value == null) return null;
  let raw = value.trim().toLowerCase().replace(/\s+/g, " ");
  if (!raw) return null;
  if (isValidISODate(raw)) return raw;
  raw = raw.replace(/^(?:by|due|on|for)\s+/, "").replace(/[.?!]+$/, "").trim();

  if (raw in RELATIVE_DAYS) return addDays(today, RELATIVE_DAYS[raw]);

  const inDays = raw.match(/^(?:in|after)\s+(\d{1,3})\s+days?$/);
  if (inDays) return addDays(today, Number(inDays[1]));
  const daysAgo = raw.match(/^(\d{1,3})\s+days?\s+ago$/);
  if (daysAgo) return addDays(today, -Number(daysAgo[1]));
  const inWeeks = raw.match(/^(?:in|after)\s+(\d{1,2})\s+weeks?$/);
  if (inWeeks) return addDays(today, Number(inWeeks[1]) * 7);

  if (raw === "next week" || raw === "in a week") return addDays(today, 7);
  if (raw === "last week" || raw === "a week ago") return addDays(today, -7);

  if (raw === "this weekend" || raw === "weekend") {
    return nextWeekday(today, 6, false);
  }
  if (raw === "next weekend") {
    const saturday = nextWeekday(today, 6, false);
    return addDays(saturday, 7);
  }
  if (raw === "end of week" || raw === "week end") {
    return nextWeekday(today, 0, false);
  }

  if (raw === "end of month" || raw === "month end" || raw === "eom") {
    return lastDayOfMonth(today);
  }
  if (raw === "start of month" || raw === "month start") {
    return `${today.slice(0, 7)}-01`;
  }
  if (raw === "end of next month" || raw === "next month end") {
    const [year, month] = today.split("-").map(Number);
    const next = shiftMonth(year, month, 1);
    return lastDayOfMonth(iso(next.year, next.month, 1));
  }

  const weekdayMatch = raw.match(/^(next|this|last)?\s*([a-z]+)$/);
  if (weekdayMatch && weekdayMatch[2] in WEEKDAYS) {
    const modifier = weekdayMatch[1];
    const target = WEEKDAYS[weekdayMatch[2]];
    if (modifier === "last") return previousWeekday(today, target);
    return nextWeekday(today, target, modifier === "next");
  }

  const dayOfMonth = raw.match(/^(?:the\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:\s+of(?:\s+the\s+month)?)?$/);
  if (dayOfMonth) {
    const day = Number(dayOfMonth[1]);
    const [year, month] = today.split("-").map(Number);
    // "on the 3rd" means the upcoming 3rd (today counts as this month).
    const sameMonth = day >= Number(today.slice(8, 10));
    const target = sameMonth ? { year, month } : shiftMonth(year, month, 1);
    if (day >= 1 && day <= daysInMonth(target.year, target.month)) {
      return iso(target.year, target.month, day);
    }
  }

  const dayMonth = raw.match(
    /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]+)(?:\s+(\d{4}))?$/,
  );
  if (dayMonth && dayMonth[2] in MONTHS) {
    const day = Number(dayMonth[1]);
    const month = MONTHS[dayMonth[2]];
    let year = dayMonth[3] ? Number(dayMonth[3]) : Number(today.slice(0, 4));
    if (day >= 1 && day <= daysInMonth(year, month)) {
      let candidate = iso(year, month, day);
      if (!dayMonth[3] && candidate < today) {
        year += 1;
        candidate = iso(year, month, day);
      }
      return candidate;
    }
  }
  const monthDay = raw.match(
    /^([a-z]+)\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?$/,
  );
  if (monthDay && monthDay[1] in MONTHS) {
    const day = Number(monthDay[2]);
    const month = MONTHS[monthDay[1]];
    let year = monthDay[3] ? Number(monthDay[3]) : Number(today.slice(0, 4));
    if (day >= 1 && day <= daysInMonth(year, month)) {
      let candidate = iso(year, month, day);
      if (!monthDay[3] && candidate < today) {
        year += 1;
        candidate = iso(year, month, day);
      }
      return candidate;
    }
  }

  return null;
}

/** Resolves spoken/written dates plus today/tomorrow/yesterday/ISO in the user's timezone. */
export function resolveAgentDate(
  value: string | null | undefined,
  context: Pick<ToolContext, "today">,
  label = "date",
): ISODate {
  const raw = (value ?? "today").trim().toLowerCase();
  if (!raw) {
    throw new ToolError(
      `Use a valid ${label} like today, tomorrow, yesterday, next Monday, end of month or YYYY-MM-DD.`,
    );
  }
  const resolved = resolveDateExpression(raw, context.today);
  if (resolved) return resolved;
  throw new ToolError(
    `Use a valid ${label} like today, tomorrow, yesterday, next Monday, end of month or YYYY-MM-DD.`,
  );
}

export function resolveOptionalAgentDate(
  value: string | null | undefined,
  context: Pick<ToolContext, "today">,
  label = "date",
): ISODate | null {
  if (value == null || value.trim() === "") return null;
  return resolveAgentDate(value, context, label);
}

const DATE_FIELDS: Record<string, readonly string[]> = {
  add_expense: ["date"],
  add_income: ["date"],
  add_task: ["dueDate"],
  reschedule_task: ["dueDate"],
  log_habit: ["date"],
  list_tasks: ["dueDate"],
};

/** Canonicalises date inputs to YYYY-MM-DD so preview, fingerprint and stored input agree. */
export function canonicalizeToolDates(
  toolName: string,
  input: Record<string, unknown>,
  today: string,
): Record<string, unknown> {
  const fields = DATE_FIELDS[toolName];
  if (!fields) return input;
  const out = { ...input };
  for (const field of fields) {
    const value = out[field];
    if (typeof value !== "string" || value.trim() === "") continue;
    out[field] = resolveAgentDate(value, { today }, field);
  }
  return out;
}

const DATE_PHRASE_PATTERN =
  /\b(?:\d{4}-\d{2}-\d{2}|day after tomorrow|day before yesterday|(?:on\s+)?the\s+\d{1,2}(?:st|nd|rd|th)|\d{1,2}(?:st|nd|rd|th)(?:\s+of(?:\s+the\s+month)?)?|(?:this|next|last)\s+weekend|end of (?:next )?month|start of month|end of week|(?:in|after)\s+\d{1,3}\s+(?:days?|weeks?)|\d{1,3}\s+days?\s+ago|(?:next|last)\s+week|(?:(?:next|this|last|on)\s+)?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|today|tomorrow|yesterday|\d{1,2}(?:st|nd|rd|th)?\s+(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)(?:\s+\d{4})?|(?:jan|january|feb|february|mar|march|apr|april|may|jun|june|jul|july|aug|august|sep|sept|september|oct|october|nov|november|dec|december)\s+\d{1,2}(?:st|nd|rd|th)?(?:\s+\d{4})?)\b/gi;

export type ExtractDatesOptions = {
  /** Kept for call-site clarity; Hinglish day words resolve by clause tense. */
  taskIntent?: boolean;
};

export type DateAmbiguity = {
  phrase: string;
  resolution: Extract<RelativeDayResolution, { kind: "ambiguous" }>;
};

export type ExtractedDateInfo = {
  dates: ISODate[];
  ambiguities: DateAmbiguity[];
};

/** All date expressions in user text, including tense-aware Hinglish day words. */
export function extractDateInfoFromText(
  text: string,
  today: ISODate,
  options: ExtractDatesOptions = {},
): ExtractedDateInfo {
  void options;
  const dates: ISODate[] = [];
  const ambiguities: DateAmbiguity[] = [];
  const add = (value: ISODate | null) => {
    if (value && !dates.includes(value)) dates.push(value);
  };
  for (const match of text.matchAll(DATE_PHRASE_PATTERN)) {
    const phrase = match[0].trim().toLowerCase();
    add(resolveDateExpression(phrase, today));
  }
  for (const mention of findRelativeDayMentions(text, today)) {
    if (mention.resolution.kind === "date") add(mention.resolution.date);
    else {
      ambiguities.push({
        phrase: mention.phrase,
        resolution: mention.resolution,
      });
    }
  }
  return { dates, ambiguities };
}

/** Distinct dates expressed in user text, resolved against the pinned local date. */
export function extractDatesFromText(
  text: string,
  today: ISODate,
  options: ExtractDatesOptions = {},
): ISODate[] {
  return extractDateInfoFromText(text, today, options).dates;
}
