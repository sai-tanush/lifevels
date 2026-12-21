import {
  fetchStravaActivitiesAfter,
  getAuthorizedStrava,
  type FetchLike,
} from "./client";
import { isStravaConfigured } from "./config";
import { importStravaActivity } from "./service";
import { getStravaSettings, updateStravaSettings } from "./store";

export type StravaSyncResult = {
  ok: boolean;
  skipped: boolean;
  message: string;
  imported: number;
  updated: number;
};

export type SyncStravaOptions = {
  fetchImpl?: FetchLike;
  /** Ignore the stored last sync time and import the last `initialDays` days. */
  initial?: boolean;
  initialDays?: number;
  now?: Date;
};

const DEFAULT_INITIAL_DAYS = 30;

export async function syncStrava(options: SyncStravaOptions = {}): Promise<StravaSyncResult> {
  if (!isStravaConfigured()) {
    return {
      ok: false,
      skipped: true,
      message: "Strava is not configured.",
      imported: 0,
      updated: 0,
    };
  }
  const now = options.now ?? new Date();

  let tokens: Awaited<ReturnType<typeof getAuthorizedStrava>>;
  try {
    tokens = await getAuthorizedStrava(options.fetchImpl, now.getTime());
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateStravaSettings({ lastSyncError: message.slice(0, 500) }).catch(() => undefined);
    return {
      ok: false,
      skipped: false,
      message: `Strava sync failed: ${message}`,
      imported: 0,
      updated: 0,
    };
  }

  if (!tokens) {
    return {
      ok: false,
      skipped: true,
      message: "Strava is not connected.",
      imported: 0,
      updated: 0,
    };
  }

  try {
    const settings = await getStravaSettings();
    const lastSyncMs = settings.lastSyncAt ? Date.parse(settings.lastSyncAt) : Number.NaN;
    const initialDays = options.initialDays ?? DEFAULT_INITIAL_DAYS;
    const afterMs =
      options.initial || !Number.isFinite(lastSyncMs)
        ? now.getTime() - initialDays * 86_400_000
        : lastSyncMs;

    const activities = await fetchStravaActivitiesAfter(
      tokens.access_token,
      Math.floor(afterMs / 1000),
      options.fetchImpl,
    );

    let imported = 0;
    let updated = 0;
    for (const activity of activities) {
      const result = await importStravaActivity(activity);
      if (result.action === "created") imported += 1;
      else if (result.action === "updated") updated += 1;
    }

    await updateStravaSettings({
      lastSyncAt: now.toISOString(),
      lastSyncError: null,
    });
    return {
      ok: true,
      skipped: false,
      message: `Strava synced: ${imported} new, ${updated} updated.`,
      imported,
      updated,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await updateStravaSettings({ lastSyncError: message.slice(0, 500) }).catch(() => undefined);
    return {
      ok: false,
      skipped: false,
      message: `Strava sync failed: ${message}`,
      imported: 0,
      updated: 0,
    };
  }
}
