export const DEFAULT_TIMEZONE = "Asia/Kolkata";
export const WEEK_STARTS_ON = 1; // Monday, fixed by DESIGN.md

const MS_PER_DAY = 86_400_000;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ISODate = string; // "YYYY-MM-DD"
export type ISOMonth = string; // "YYYY-MM"

export type Period = {
  start: ISODate;
  end: ISODate;
};

/** Today's date (YYYY-MM-DD) in the given timezone. Defaults to Asia/Kolkata. */
export function todayISO(timeZone: string = DEFAULT_TIMEZONE): ISODate {
  return formatInTimeZone(new Date(), timeZone);
}

/** Current instant formatted as YYYY-MM-DD in the given timezone. */
export function formatInTimeZone(date: Date, timeZone: string = DEFAULT_TIMEZONE): ISODate {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: DEFAULT_TIMEZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  }
}

export function isValidISODate(value: string): boolean {
  if (!ISO_DATE_RE.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1) return false;
  return d <= daysInMonth(y, m);
}

export function parseISODate(date: ISODate): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function toISODate(date: Date): ISODate {
  return date.toISOString().slice(0, 10);
}

export function toISOMonth(date: ISODate): ISOMonth {
  return date.slice(0, 7);
}

export function addDays(date: ISODate, days: number): ISODate {
  const d = parseISODate(date);
  d.setUTCDate(d.getUTCDate() + days);
  return toISODate(d);
}

export function addMonths(date: ISODate, months: number): ISODate {
  const [y, m, d] = date.split("-").map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const ty = target.getUTCFullYear();
  const tm = target.getUTCMonth() + 1;
  const td = Math.min(d, daysInMonth(ty, tm));
  return `${ty}-${pad2(tm)}-${pad2(td)}`;
}

/** Whole days from `from` to `to` (positive when `to` is later). */
export function diffDays(to: ISODate, from: ISODate): number {
  return Math.round((parseISODate(to).getTime() - parseISODate(from).getTime()) / MS_PER_DAY);
}

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

export function daysInYear(year: number): number {
  return isLeapYear(year) ? 366 : 365;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/** 1-based day index within the year (Jan 1 → 1). */
export function dayOfYear(date: ISODate): number {
  const [y] = date.split("-").map(Number);
  return diffDays(date, `${y}-01-01`) + 1;
}

export function yearOf(date: ISODate): number {
  return Number(date.slice(0, 4));
}

export function quarterOf(date: ISODate): number {
  return Math.floor((Number(date.slice(5, 7)) - 1) / 3) + 1;
}

/** Monday of the ISO week containing `date`. */
export function startOfISOWeek(date: ISODate): ISODate {
  const dow = parseISODate(date).getUTCDay(); // 0 Sun … 6 Sat
  const daysSinceMonday = (dow + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

export function endOfISOWeek(date: ISODate): ISODate {
  return addDays(startOfISOWeek(date), 6);
}

/** ISO 8601 week number (weeks start Monday; week 1 contains the first Thursday). */
export function isoWeekNumber(date: ISODate): number {
  const d = parseISODate(date);
  const dayNr = (d.getUTCDay() + 6) % 7;
  const thursday = new Date(d);
  thursday.setUTCDate(d.getUTCDate() - dayNr + 3);
  const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const week1Thursday = new Date(jan4);
  week1Thursday.setUTCDate(jan4.getUTCDate() - ((jan4.getUTCDay() + 6) % 7) + 3);
  return 1 + Math.round((thursday.getTime() - week1Thursday.getTime()) / (7 * MS_PER_DAY));
}

/** ISO week-numbering year (can differ from calendar year around Jan 1 / Dec 31). */
export function isoWeekYear(date: ISODate): number {
  const thursday = addDays(startOfISOWeek(date), 3);
  return yearOf(thursday);
}

export function yearPeriod(year: number): Period {
  return { start: `${year}-01-01`, end: `${year}-12-31` };
}

export function quarterPeriod(year: number, quarter: 1 | 2 | 3 | 4): Period {
  const startMonth = (quarter - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  return {
    start: `${year}-${pad2(startMonth)}-01`,
    end: `${year}-${pad2(endMonth)}-${pad2(daysInMonth(year, endMonth))}`,
  };
}

export function monthPeriod(year: number, month: number): Period {
  return {
    start: `${year}-${pad2(month)}-01`,
    end: `${year}-${pad2(month)}-${pad2(daysInMonth(year, month))}`,
  };
}

/** Period for a "YYYY-MM" month key. */
export function monthKeyPeriod(month: ISOMonth): Period {
  const [y, m] = month.split("-").map(Number);
  return monthPeriod(y, m);
}

export function weekPeriod(date: ISODate): Period {
  return { start: startOfISOWeek(date), end: endOfISOWeek(date) };
}

export function addMonthsToMonth(month: ISOMonth, months: number): ISOMonth {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}`;
}

export function currentMonth(timeZone: string = DEFAULT_TIMEZONE): ISOMonth {
  return todayISO(timeZone).slice(0, 7);
}

export function daysOfMonth(month: ISOMonth): ISODate[] {
  const { start, end } = monthKeyPeriod(month);
  const total = diffDays(end, start) + 1;
  return Array.from({ length: total }, (_, i) => addDays(start, i));
}

export function weekDays(date: ISODate): ISODate[] {
  const start = startOfISOWeek(date);
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

export type YearProgress = {
  year: number;
  day: number;
  days: number;
  /** 0–100, rounded to one decimal. */
  percent: number;
  remainingDays: number;
};

export function yearProgress(date: ISODate = todayISO()): YearProgress {
  const year = yearOf(date);
  const day = dayOfYear(date);
  const days = daysInYear(year);
  const percent = Math.round((day / days) * 1000) / 10;
  return { year, day, days, percent, remainingDays: days - day };
}

/** e.g. "21 Dec" or "21 Dec 2026" when `year` is true. */
export function formatDayMonth(date: ISODate, options: { year?: boolean } = {}): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    ...(options.year ? { year: "numeric" as const } : {}),
  })
    .format(parseISODate(date))
    .replace(".", "");
}

/** e.g. "Mon, 21 Dec". */
export function formatDayMonthWithWeekday(date: ISODate): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  })
    .format(parseISODate(date))
    .replace(".", "");
}

/** e.g. "Monday, 21 December". */
export function formatLongDayMonth(date: ISODate): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(parseISODate(date));
}

/** e.g. "20 Dec 2026" */
export function formatDate(date: ISODate, month: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    day: "numeric",
    month,
    year: "numeric",
  }).format(parseISODate(date));
}

/** e.g. "Sat" or "Saturday" */
export function formatWeekday(date: ISODate, width: "short" | "long" = "long"): string {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", weekday: width }).format(
    parseISODate(date),
  );
}

/** e.g. "20 Dec 2026" plus weekday: "Sun, 20 Dec 2026" */
export function formatDateWithWeekday(date: ISODate): string {
  return `${formatWeekday(date, "short")}, ${formatDate(date)}`;
}

/** e.g. "Dec" for a "YYYY-MM" key. */
export function formatMonthShort(month: ISOMonth): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: "short",
  })
    .format(new Date(Date.UTC(y, m - 1, 1)))
    .replace(".", "");
}

/** e.g. "December 2026" for a "YYYY-MM" key. */
export function formatMonth(month: ISOMonth, style: "short" | "long" = "long"): string {
  const [y, m] = month.split("-").map(Number);
  return new Intl.DateTimeFormat("en-IN", {
    timeZone: "UTC",
    month: style,
    year: "numeric",
  }).format(new Date(Date.UTC(y, m - 1, 1)));
}

/** Timestamp (ms) for the start of a date at 00:00 in the given timezone, or null if unsupported. */
export function startOfDayTimestamp(date: ISODate, timeZone: string = DEFAULT_TIMEZONE): number {
  return zonedMidnightUTC(date, timeZone);
}

function zonedMidnightUTC(date: ISODate, timeZone: string): number {
  const [y, m, d] = date.split("-").map(Number);
  const utcGuess = Date.UTC(y, m - 1, d);
  const offset = timeZoneOffsetMs(new Date(utcGuess), timeZone);
  return utcGuess - offset;
}

/** Offset of timezone from UTC at a given instant (positive east of UTC). */
export function timeZoneOffsetMs(date: Date, timeZone: string): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    }).formatToParts(date);
    const map: Record<string, number> = {};
    for (const part of parts) {
      if (part.type !== "literal") map[part.type] = Number(part.value);
    }
    const asUTC = Date.UTC(
      map.year,
      (map.month ?? 1) - 1,
      map.day ?? 1,
      map.hour ?? 0,
      map.minute ?? 0,
      map.second ?? 0,
    );
    return asUTC - date.getTime();
  } catch {
    return 330 * 60 * 1000; // fall back to IST
  }
}

/** Human-friendly relative label for a date: Today, Tomorrow, Yesterday, or formatted date. */
export function relativeDayLabel(date: ISODate, today: ISODate = todayISO()): string {
  const delta = diffDays(date, today);
  if (delta === 0) return "Today";
  if (delta === 1) return "Tomorrow";
  if (delta === -1) return "Yesterday";
  return formatDate(date);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}
