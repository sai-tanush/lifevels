"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { calendarEventsCache } from "@/server/db/schema";
import {
  CALENDAR_SOURCE,
  deleteGoogleIntegration,
  fetchGoogleCalendarList,
  getAuthorizedClient,
  getGoogleSettings,
  isGoogleConfigured,
  syncGoogleCalendar,
  updateGoogleSettings,
} from "@/server/integrations/google";

function revalidateCalendar() {
  revalidatePath("/settings/integrations");
  revalidatePath("/dashboard");
  revalidatePath("/today");
}

export async function disconnectGoogleAction(): Promise<void> {
  const db = await getDb();
  await deleteGoogleIntegration();
  await db.delete(calendarEventsCache).where(eq(calendarEventsCache.source, CALENDAR_SOURCE));
  revalidateCalendar();
  redirect("/settings/integrations?success=disconnected");
}

export async function syncGoogleAction(): Promise<void> {
  if (!isGoogleConfigured()) redirect("/settings/integrations?error=not_configured");
  const result = await syncGoogleCalendar();
  revalidateCalendar();
  if (!result.ok) redirect("/settings/integrations?error=sync");
  redirect(`/settings/integrations?success=synced&count=${result.synced}`);
}

export async function saveCalendarsAction(formData: FormData): Promise<void> {
  if (!isGoogleConfigured()) redirect("/settings/integrations?error=not_configured");
  const ids = Array.from(
    new Set(
      formData
        .getAll("calendarId")
        .map((value) => String(value).trim())
        .filter(Boolean),
    ),
  );
  if (ids.length === 0) redirect("/settings/integrations?error=no_calendars");

  const settings = await getGoogleSettings();
  const available = settings.availableCalendars ?? [];
  const allowed = available.length > 0 ? new Set(available.map((item) => item.id)) : null;
  const selected = allowed ? ids.filter((id) => allowed.has(id)) : ids;
  if (selected.length === 0) redirect("/settings/integrations?error=no_calendars");

  await updateGoogleSettings({ selectedCalendarIds: selected });
  const result = await syncGoogleCalendar();
  revalidateCalendar();
  if (!result.ok) redirect("/settings/integrations?error=sync");
  redirect("/settings/integrations?success=calendars");
}

export async function refreshCalendarsAction(): Promise<void> {
  if (!isGoogleConfigured()) redirect("/settings/integrations?error=not_configured");
  let auth: Awaited<ReturnType<typeof getAuthorizedClient>>;
  try {
    auth = await getAuthorizedClient();
  } catch {
    redirect("/settings/integrations?error=refresh");
  }
  if (!auth) redirect("/settings/integrations?error=not_connected");

  try {
    const calendars = await fetchGoogleCalendarList(auth.client);
    const settings = await getGoogleSettings();
    const current = settings.selectedCalendarIds ?? [];
    const availableIds = new Set(calendars.map((item) => item.id));
    let selected = current.filter((id) => availableIds.has(id));
    if (selected.length === 0) {
      const primary = calendars.filter((item) => item.primary).map((item) => item.id);
      selected = primary.length > 0 ? primary : calendars.slice(0, 1).map((item) => item.id);
    }
    await updateGoogleSettings({
      availableCalendars: calendars,
      selectedCalendarIds: selected,
      lastSyncError: null,
    });
  } catch {
    redirect("/settings/integrations?error=refresh");
  }
  revalidateCalendar();
  redirect("/settings/integrations?success=calendars_refreshed");
}
