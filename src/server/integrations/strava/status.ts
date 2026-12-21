import { getStravaEnv } from "./config";
import { countStravaActivities, findStravaDuplicates, type StravaDuplicate } from "./service";
import { getStravaIntegrationRow, type StravaSettings } from "./store";

export type StravaConnectionStatus = {
  configured: boolean;
  webhookConfigured: boolean;
  connected: boolean;
  athleteId: string | null;
  athleteName: string | null;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  importedCount: number;
  duplicates: StravaDuplicate[];
};

export async function getStravaConnectionStatus(): Promise<StravaConnectionStatus> {
  const env = getStravaEnv();
  const configured = Boolean(env.clientId && env.clientSecret);
  const appUrl = process.env.APP_URL?.trim() ?? "";
  const webhookConfigured = Boolean(
    configured && env.webhookVerifyToken && /^https:\/\//i.test(appUrl),
  );
  const row = await getStravaIntegrationRow();
  const connected = Boolean(row?.tokensEncrypted);
  const settings = (row?.settings as StravaSettings | null) ?? {};
  const [importedCount, duplicates] = await Promise.all([
    countStravaActivities(),
    findStravaDuplicates().catch(() => []),
  ]);
  return {
    configured,
    webhookConfigured,
    connected,
    athleteId: settings.athleteId ?? null,
    athleteName: settings.athleteName ?? null,
    lastSyncAt: settings.lastSyncAt ?? null,
    lastSyncError: settings.lastSyncError ?? null,
    importedCount,
    duplicates,
  };
}
