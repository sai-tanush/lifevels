import { eq } from "drizzle-orm";
import { systemDb } from "@/server/system/client";
import { systemSettings } from "@/server/system/schema";

export const STRAVA_SUBSCRIPTION_ID_KEY = "strava.subscription_id";

export function getStoredStravaSubscriptionId(): string | null {
  const row = systemDb
    .select({ value: systemSettings.value })
    .from(systemSettings)
    .where(eq(systemSettings.key, STRAVA_SUBSCRIPTION_ID_KEY))
    .get();
  const value = row?.value?.trim();
  return value ? value : null;
}

export function setStoredStravaSubscriptionId(id: string | number): void {
  const value = String(id).trim();
  if (!value) return;
  systemDb
    .insert(systemSettings)
    .values({ key: STRAVA_SUBSCRIPTION_ID_KEY, value })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value, updatedAt: new Date() },
    })
    .run();
}

export function clearStoredStravaSubscriptionId(): void {
  systemDb
    .delete(systemSettings)
    .where(eq(systemSettings.key, STRAVA_SUBSCRIPTION_ID_KEY))
    .run();
}
