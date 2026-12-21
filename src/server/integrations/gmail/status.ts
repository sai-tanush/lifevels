import { countPendingAlerts } from "@/server/services/alerts/inbox";
import { normalizeSenderList, resolveAlertSenders } from "@/server/services/alerts/query";
import { GMAIL_CALLBACK_PATH, isGmailAlertsEnabled, isGmailConfigured } from "./config";
import { getGmailIntegrationRow, type GmailAlertSettings } from "./store";

export type GmailConnectionStatus = {
  enabled: boolean;
  configured: boolean;
  connected: boolean;
  needsReconnect: boolean;
  accountEmail: string | null;
  lastSyncAt: string | null;
  lastSyncError: string | null;
  senders: string[];
  autoAcceptSenders: string[];
  redirectUri: string | null;
  pendingCount: number;
};

export async function getGmailConnectionStatus(): Promise<GmailConnectionStatus> {
  const configured = isGmailConfigured();
  const row = await getGmailIntegrationRow();
  const settings = (row?.settings as GmailAlertSettings | null) ?? {};
  const senders = resolveAlertSenders(settings.senders);
  const autoAcceptSenders = normalizeSenderList(settings.autoAcceptSenders ?? []).filter(
    (sender) => senders.includes(sender),
  );
  const needsReconnect = Boolean(settings.needsReconnect);
  const connected = Boolean(row?.tokensEncrypted) && !needsReconnect;
  const pendingCount = await countPendingAlerts();
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "");
  return {
    enabled: isGmailAlertsEnabled(),
    configured,
    connected,
    needsReconnect,
    accountEmail: settings.accountEmail ?? null,
    lastSyncAt: settings.lastSyncAt ?? null,
    lastSyncError: settings.lastSyncError ?? null,
    senders,
    autoAcceptSenders,
    redirectUri: appUrl ? `${appUrl}${GMAIL_CALLBACK_PATH}` : null,
    pendingCount,
  };
}
