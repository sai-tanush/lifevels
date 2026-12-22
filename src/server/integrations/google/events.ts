import { asc, lt } from "drizzle-orm";
import { google } from "googleapis";
import { getDb } from "@/server/db/context";
import { calendarEventsCache } from "@/server/db/schema";
import { addDays, startOfDayTimestamp, type ISODate } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { safeTimeZone } from "@/server/jobs/schedule";
import { getAuthorizedClient } from "./client";
import { isGoogleConfigured } from "./config";
import { getGoogleSettings } from "./store";

export type CalendarEventItem = {
  id: string;
  title: string;
  /** Epoch ms. */
  start: number;
  /** Epoch ms; null when the source has no end. */
  end: number | null;
  allDay: boolean;
  source: string;
};

/** Cached events that overlap the given calendar date in the user's timezone. */
export async function getEventsForDate(date: ISODate): Promise<CalendarEventItem[]> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const timeZone = safeTimeZone(timezone);
  const dayStart = startOfDayTimestamp(date, timeZone);
  const dayEnd = startOfDayTimestamp(addDays(date, 1), timeZone);
  const rows = await db
    .select()
    .from(calendarEventsCache)
    .where(lt(calendarEventsCache.start, new Date(dayEnd)))
    .orderBy(asc(calendarEventsCache.start));
  return rows
    .filter((row) => {
      const start = row.start.getTime();
      const end = row.end ? row.end.getTime() : null;
      if (end != null) return end > dayStart && start < dayEnd;
      return start >= dayStart && start < dayEnd;
    })
    .map((row) => ({
      id: row.id,
      title: row.title,
      start: row.start.getTime(),
      end: row.end ? row.end.getTime() : null,
      allDay: row.allDay,
      source: row.source,
    }))
    .sort(
      (a, b) =>
        Number(b.allDay) - Number(a.allDay) ||
        a.start - b.start ||
        a.title.localeCompare(b.title),
    );
}

export type CreateCalendarEventInput = {
  title: string;
  start: Date | string;
  end?: Date | string;
  description?: string;
  calendarId?: string;
};

export type CreateCalendarEventResult = {
  ok: boolean;
  eventId?: string;
  htmlLink?: string;
  calendarId?: string;
  error?: string;
};

/** Pushes a gym/study block to the user's primary selected Google calendar. */
export async function createCalendarEvent(
  input: CreateCalendarEventInput,
): Promise<CreateCalendarEventResult> {
  if (!isGoogleConfigured()) {
    return { ok: false, error: "Google Calendar is not configured." };
  }
  let auth: Awaited<ReturnType<typeof getAuthorizedClient>>;
  try {
    auth = await getAuthorizedClient();
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
  if (!auth) {
    return { ok: false, error: "Google Calendar is not connected." };
  }

  const settings = await getGoogleSettings();
  const { timezone } = await getAppSettings();
  const timeZone = safeTimeZone(timezone);
  const calendarId = input.calendarId ?? settings.selectedCalendarIds?.[0] ?? "primary";
  const start = input.start instanceof Date ? input.start : new Date(input.start);
  const end = input.end
    ? input.end instanceof Date
      ? input.end
      : new Date(input.end)
    : new Date(start.getTime() + 60 * 60 * 1000);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end <= start) {
    return { ok: false, error: "Provide a valid start and end time." };
  }

  try {
    const calendar = google.calendar({ version: "v3", auth: auth.client });
    const { data } = await calendar.events.insert({
      calendarId,
      requestBody: {
        summary: input.title,
        description: input.description,
        start: { dateTime: start.toISOString(), timeZone },
        end: { dateTime: end.toISOString(), timeZone },
      },
    });
    return {
      ok: true,
      eventId: data.id ?? undefined,
      htmlLink: data.htmlLink ?? undefined,
      calendarId,
    };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}
