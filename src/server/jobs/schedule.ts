import { DEFAULT_TIMEZONE, addDays, formatInTimeZone, timeZoneOffsetMs } from "@/lib/dates";

export const LOCAL_TARGET_WINDOW_MS = 60 * 60 * 1000;

export type LocalTarget = {
  hour: number;
  minute: number;
};

/** "HH:mm" 24-hour local time, or null when malformed. */
export function parseLocalTime(value: string): LocalTarget | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return null;
  return { hour, minute };
}

/** Falls back to the app default timezone when a stored value is empty or invalid. */
export function safeTimeZone(value: string | null | undefined): string {
  const candidate = (value ?? "").trim();
  if (!candidate) return DEFAULT_TIMEZONE;
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/** Instant (UTC) of a wall-clock date and time in `timeZone`. Handles DST offsets. */
export function zonedDateTimeToUtc(
  date: string,
  target: LocalTarget,
  timeZone: string,
): Date {
  const [year, month, day] = date.split("-").map(Number);
  const localAsUtc = Date.UTC(year, month - 1, day, target.hour, target.minute, 0, 0);
  let instant = localAsUtc;
  for (let i = 0; i < 3; i += 1) {
    const offset = timeZoneOffsetMs(new Date(instant), timeZone);
    const next = localAsUtc - offset;
    if (next === instant) break;
    instant = next;
  }
  return new Date(instant);
}

export type LocalTargetHit = {
  /** Local calendar date (YYYY-MM-DD) whose target was just reached. */
  date: string;
  targetAt: Date;
};

/**
 * An hourly trigger calls this to find whether the user's local target time
 * (for example 00:05 or 23:59) fell within the last hour. At 00:30 on the
 * 22nd, a 23:59 target belongs to the 21st.
 */
export function localTargetDue(
  now: Date,
  timeZone: string,
  target: LocalTarget,
  windowMs: number = LOCAL_TARGET_WINDOW_MS,
): LocalTargetHit | null {
  const zone = safeTimeZone(timeZone);
  const today = formatInTimeZone(now, zone);
  for (const date of [today, addDays(today, -1)]) {
    const targetAt = zonedDateTimeToUtc(date, target, zone);
    const elapsed = now.getTime() - targetAt.getTime();
    if (elapsed >= 0 && elapsed < windowMs) {
      return { date, targetAt };
    }
  }
  return null;
}

/** Current "HH:mm" in the given timezone. */
export function localTimeHM(now: Date, timeZone: string): string {
  const zone = safeTimeZone(timeZone);
  try {
    return new Intl.DateTimeFormat("en-GB", {
      timeZone: zone,
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).format(now);
  } catch {
    return "00:00";
  }
}

export function localDateInZone(now: Date, timeZone: string): string {
  return formatInTimeZone(now, safeTimeZone(timeZone));
}
