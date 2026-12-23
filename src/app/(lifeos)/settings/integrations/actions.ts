"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getCurrentUserId, getDb } from "@/server/db/context";
import { withActivity } from "@/server/admin/activity/record";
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
import {
  disconnectStrava,
  isStravaConfigured,
  mergeStravaDuplicate,
  syncStrava,
} from "@/server/integrations/strava";

function revalidateCalendar() {
  revalidatePath("/settings/integrations");
  revalidatePath("/dashboard");
  revalidatePath("/today");
}

function revalidateStrava() {
  revalidatePath("/settings/integrations");
  revalidatePath("/dashboard");
  revalidatePath("/today");
  revalidatePath("/daily");
  revalidatePath("/gym");
  revalidatePath("/gym/log");
  revalidatePath("/gym/records");
  revalidatePath("/hobbies");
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
  const result = await withActivity("calendar.synced", () => syncGoogleCalendar());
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

export async function syncStravaAction(): Promise<void> {
  if (!isStravaConfigured()) redirect("/settings/integrations?error=strava_not_configured");
  const result = await syncStrava();
  revalidateStrava();
  if (!result.ok) redirect("/settings/integrations?error=strava_sync");
  redirect(
    `/settings/integrations?success=strava_synced&imported=${result.imported}&updated=${result.updated}`,
  );
}

export async function disconnectStravaAction(formData: FormData): Promise<void> {
  const keepImported = formData.get("keepImported") != null;
  const userId = await getCurrentUserId();
  const result = await disconnectStrava({ keepImported, userId });
  revalidateStrava();
  const removed = result.removedImports > 0 ? `&removed=${result.removedImports}` : "";
  redirect(`/settings/integrations?success=strava_disconnected${removed}`);
}

export async function mergeStravaDuplicateAction(formData: FormData): Promise<void> {
  const importedWorkoutId = String(formData.get("importedWorkoutId") ?? "").trim();
  const manualWorkoutId = String(formData.get("manualWorkoutId") ?? "").trim() || null;
  if (!importedWorkoutId) redirect("/settings/integrations?error=strava_merge");
  const merged = await mergeStravaDuplicate(importedWorkoutId, manualWorkoutId);
  revalidateStrava();
  if (!merged) redirect("/settings/integrations?error=strava_merge");
  redirect("/settings/integrations?success=strava_merged");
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
