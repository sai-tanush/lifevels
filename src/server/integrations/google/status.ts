import { getGoogleEnv } from "./config";
import {
  getIntegrationRow,
  type GoogleCalendarInfo,
  type GoogleCalendarSettings,
} from "./store";

export type GoogleConnectionStatus = {
  configured: boolean;
  connected: boolean;
  accountEmail: string | null;
  selectedCalendarIds: string[];
  availableCalendars: GoogleCalendarInfo[];
  lastSyncAt: string | null;
  lastSyncError: string | null;
  redirectUri: string | null;
};

export async function getGoogleConnectionStatus(): Promise<GoogleConnectionStatus> {
  const env = getGoogleEnv();
  const configured = Boolean(env.clientId && env.clientSecret);
  const row = await getIntegrationRow();
  const connected = Boolean(row?.tokensEncrypted);
  const settings = (row?.settings as GoogleCalendarSettings | null) ?? {};
  const availableCalendars = settings.availableCalendars ?? [];
  const selectedCalendarIds =
    settings.selectedCalendarIds && settings.selectedCalendarIds.length > 0
      ? settings.selectedCalendarIds
      : availableCalendars.filter((item) => item.primary).map((item) => item.id);

  return {
    configured,
    connected,
    accountEmail: settings.accountEmail ?? null,
    selectedCalendarIds,
    availableCalendars,
    lastSyncAt: settings.lastSyncAt ?? null,
    lastSyncError: settings.lastSyncError ?? null,
    redirectUri: env.redirectUri,
  };
}
