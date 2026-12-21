import { google } from "googleapis";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { calendarEventsCache } from "@/server/db/schema";
import { addDays, formatInTimeZone, startOfDayTimestamp } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { safeTimeZone } from "@/server/jobs/schedule";
import { getAuthorizedClient, type GoogleOAuthClient } from "./client";
import { isGoogleConfigured } from "./config";
import {
  getGoogleSettings,
  updateGoogleSettings,
  type GoogleCalendarInfo,
  type GoogleCalendarSettings,
} from "./store";

export const CALENDAR_SOURCE = "google";

export type CalendarSyncResult = {
  ok: boolean;
  skipped: boolean;
  message: string;
  synced: number;
  calendars: number;
};

export async function fetchGoogleCalendarList(
  client: GoogleOAuthClient,
): Promise<GoogleCalendarInfo[]> {
  const calendar = google.calendar({ version: "v3", auth: client });
  const { data } = await calendar.calendarList.list({ maxResults: 100 });
  return (data.items ?? [])
    .filter((item): item is typeof item & { id: string } => Boolean(item.id))
    .map((item) => ({
      id: item.id,
      summary: item.summaryOverride ?? item.summary ?? item.id,
      primary: Boolean(item.primary),
      color: item.backgroundColor ?? null,
    }))
    .sort(
      (a, b) => Number(b.primary) - Number(a.primary) || a.summary.localeCompare(b.summary),
    );
}

type CachedEvent = {
  externalId: string;
  start: number;
  end: number | null;
  title: string;
  allDay: boolean;
};

export function calendarSyncRange(
  timezone: string | null | undefined,
  now: Date = new Date(),
): { timeZone: string; today: string; timeMin: Date; timeMax: Date } {
  const timeZone = safeTimeZone(timezone);
  const today = formatInTimeZone(now, timeZone);
  const timeMin = new Date(startOfDayTimestamp(today, timeZone));
  const timeMax = new Date(startOfDayTimestamp(addDays(today, 30), timeZone));
  return { timeZone, today, timeMin, timeMax };
}

export async function syncGoogleCalendar(): Promise<CalendarSyncResult> {
  const db = await getDb();
  if (!isGoogleConfigured()) {
    return {
      ok: false,
      skipped: true,
      message: "Google Calendar is not configured.",
      synced: 0,
      calendars: 0,
    };
  }

  let auth: Awaited<ReturnType<typeof getAuthorizedClient>>;
  try {
    auth = await getAuthorizedClient();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateGoogleSettings({ lastSyncError: message.slice(0, 500) }).catch(() => undefined);
    return {
      ok: false,
      skipped: false,
      message: `Calendar sync failed: ${message}`,
      synced: 0,
      calendars: 0,
    };
  }

  if (!auth) {
    return {
      ok: false,
      skipped: true,
      message: "Google Calendar is not connected.",
      synced: 0,
      calendars: 0,
    };
  }

  try {
    const calendar = google.calendar({ version: "v3", auth: auth.client });
    const settings: GoogleCalendarSettings = await getGoogleSettings();
    let available = settings.availableCalendars ?? [];
    if (available.length === 0) {
      available = await fetchGoogleCalendarList(auth.client);
    }

    const selected =
      settings.selectedCalendarIds && settings.selectedCalendarIds.length > 0
        ? settings.selectedCalendarIds
        : available.filter((item) => item.primary).map((item) => item.id);
    const calendarIds = selected.length > 0 ? selected : ["primary"];

    const { timezone } = await getAppSettings();
    const { timeZone, timeMin, timeMax } = calendarSyncRange(timezone);

    const collected: CachedEvent[] = [];
    for (const calendarId of calendarIds) {
      let pageToken: string | undefined;
      let pages = 0;
      do {
        const { data } = await calendar.events.list({
          calendarId,
          timeMin: timeMin.toISOString(),
          timeMax: timeMax.toISOString(),
          singleEvents: true,
          orderBy: "startTime",
          maxResults: 250,
          pageToken,
        });
        for (const event of data.items ?? []) {
          if (!event.id || event.status === "cancelled") continue;
          let startMs: number | null = null;
          let endMs: number | null = null;
          let allDay = false;

          if (event.start?.dateTime) {
            const parsed = new Date(event.start.dateTime);
            if (!Number.isNaN(parsed.getTime())) startMs = parsed.getTime();
          } else if (event.start?.date) {
            startMs = startOfDayTimestamp(event.start.date, timeZone);
            allDay = true;
          }
          if (event.end?.dateTime) {
            const parsed = new Date(event.end.dateTime);
            if (!Number.isNaN(parsed.getTime())) endMs = parsed.getTime();
          } else if (event.end?.date) {
            endMs = startOfDayTimestamp(event.end.date, timeZone);
          }
          if (startMs == null) continue;

          collected.push({
            externalId: `${calendarId}:${event.id}`,
            start: startMs,
            end: endMs,
            title: (event.summary ?? "(No title)").slice(0, 300),
            allDay,
          });
        }
        pageToken = data.nextPageToken ?? undefined;
        pages += 1;
      } while (pageToken && pages < 10);
    }

    const now = new Date();
    db.transaction((tx) => {
      tx.delete(calendarEventsCache).where(eq(calendarEventsCache.source, CALENDAR_SOURCE)).run();
      for (const item of collected) {
        tx.insert(calendarEventsCache)
          .values({
            externalId: item.externalId,
            start: new Date(item.start),
            end: item.end != null ? new Date(item.end) : null,
            title: item.title,
            source: CALENDAR_SOURCE,
            allDay: item.allDay,
            updatedAt: now,
          })
          .run();
      }
    });

    await updateGoogleSettings({
      availableCalendars: available,
      selectedCalendarIds: calendarIds,
      lastSyncAt: now.toISOString(),
      lastSyncError: null,
    });

    return {
      ok: true,
      skipped: false,
      message: `Synced ${collected.length} event(s) from ${calendarIds.length} calendar(s).`,
      synced: collected.length,
      calendars: calendarIds.length,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateGoogleSettings({ lastSyncError: message.slice(0, 500) }).catch(() => undefined);
    return {
      ok: false,
      skipped: false,
      message: `Calendar sync failed: ${message}`,
      synced: 0,
      calendars: 0,
    };
  }
}
