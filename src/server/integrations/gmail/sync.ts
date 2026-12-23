import { getDb } from "@/server/db/context";
import { alertInbox } from "@/server/db/schema";
import {
  acceptAlert,
  insertAlertRow,
  loadAlertContext,
  prepareAlertRow,
} from "@/server/services/alerts/inbox";
import { parseAlertEmail } from "@/server/services/alerts/parse";
import { buildAlertSearchQuery, normalizeSenderList, resolveAlertSenders } from "@/server/services/alerts/query";
import { getGmailAccess } from "./access";
import {
  getGmailAccessToken,
  refreshGmailAfterUnauthorized,
} from "./auth";
import {
  GmailApiError,
  GmailOAuthError,
  GmailReconnectRequiredError,
  getGmailMessage,
  listGmailMessageIds,
  type FetchLike,
} from "./client";
import { isGmailAlertsEnabled, isGmailConfigured } from "./config";
import {
  getGmailIntegrationRow,
  getGmailSettings,
  markGmailRevoked,
  updateGmailSettings,
} from "./store";

export type GmailSyncResult = {
  ok: boolean;
  skipped: boolean;
  needsReconnect?: boolean;
  message: string;
  checked: number;
  added: number;
  unreadable: number;
  accepted: number;
};

function skipped(message: string, needsReconnect = false): GmailSyncResult {
  return {
    ok: false,
    skipped: true,
    ...(needsReconnect ? { needsReconnect: true } : {}),
    message,
    checked: 0,
    added: 0,
    unreadable: 0,
    accepted: 0,
  };
}

export async function syncGmailAlerts(options: {
  fetchImpl?: FetchLike;
  now?: Date;
} = {}): Promise<GmailSyncResult> {
  if (!isGmailAlertsEnabled()) return skipped("Gmail alerts are off.");
  const access = await getGmailAccess();
  if (!access.allowed) return skipped("Gmail alerts are only available to the owner.");
  if (!isGmailConfigured()) return skipped("Gmail alerts are not set up.");

  const now = options.now ?? new Date();
  const fetchImpl = options.fetchImpl ?? fetch;
  const row = await getGmailIntegrationRow();
  const settings = await getGmailSettings();
  if (!row?.tokensEncrypted) {
    if (settings.needsReconnect) {
      return skipped("Gmail access was revoked. Reconnect Gmail.", true);
    }
    return skipped("Gmail is not connected.");
  }

  let accessToken: string | null;
  try {
    accessToken = await getGmailAccessToken({ fetchImpl, now });
  } catch (error) {
    if (error instanceof GmailReconnectRequiredError) {
      await markGmailRevoked(error.message);
      return skipped(error.message, true);
    }
    const message = error instanceof Error ? error.message : String(error);
    await updateGmailSettings({ lastSyncError: message.slice(0, 500) }).catch(() => undefined);
    return {
      ok: false,
      skipped: false,
      message: `Gmail sync failed: ${message}`,
      checked: 0,
      added: 0,
      unreadable: 0,
      accepted: 0,
    };
  }
  if (!accessToken) return skipped("Gmail is not connected.");

  const request = async <T>(fn: (token: string) => Promise<T>): Promise<T> => {
    try {
      return await fn(accessToken!);
    } catch (error) {
      if (error instanceof GmailApiError && error.status === 401) {
        accessToken = await refreshGmailAfterUnauthorized({ fetchImpl, now });
        return fn(accessToken);
      }
      throw error;
    }
  };

  try {
    const senders = resolveAlertSenders(settings.senders);
    const query = buildAlertSearchQuery({ senders, lastSyncAt: settings.lastSyncAt, now });
    if (!query) {
      await updateGmailSettings({
        lastSyncAt: now.toISOString(),
        lastSyncError: null,
        needsReconnect: false,
      });
      return skipped("No alert senders are configured.");
    }

    const ids = await request((token) => listGmailMessageIds(token, query, fetchImpl));
    const db = await getDb();
    const existingRows = await db
      .select({ messageId: alertInbox.messageId })
      .from(alertInbox);
    const existingIds = new Set(existingRows.map((item) => item.messageId));
    const newIds = ids.filter((id) => !existingIds.has(id));

    let added = 0;
    let unreadable = 0;
    let accepted = 0;
    if (newIds.length > 0) {
      const context = await loadAlertContext();
      const autoAccept = new Set(normalizeSenderList(settings.autoAcceptSenders ?? []));
      for (const id of newIds) {
        if (existingIds.has(id)) continue;
        existingIds.add(id);
        const message = await request((token) => getGmailMessage(token, id, fetchImpl, now));
        const parsed = parseAlertEmail({
          messageId: message.id,
          from: message.from,
          subject: message.subject,
          body: message.body,
          receivedAt: message.receivedAt,
        });
        const prepared = prepareAlertRow({
          messageId: message.id,
          receivedAt: message.receivedAt,
          sender: message.from,
          subject: message.subject,
          parsed,
          context,
        });
        const inserted = await insertAlertRow(prepared);
        if (!inserted.inserted || !inserted.id) continue;
        added += 1;
        if (!parsed) {
          unreadable += 1;
          continue;
        }
        if (autoAccept.has(message.from) && prepared.accountId) {
          try {
            await acceptAlert(inserted.id);
            accepted += 1;
          } catch {
            // Leave it pending for review when auto-accept cannot create the entry.
          }
        }
      }
    }

    try {
      const { syncAlertSuggestions } = await import("@/server/agent/suggestions");
      await syncAlertSuggestions({ now });
    } catch {
      // Suggestions are best-effort; the sync itself still succeeds.
    }

    await updateGmailSettings({
      lastSyncAt: now.toISOString(),
      lastSyncError: null,
      needsReconnect: false,
    });
    const parts = [
      `Checked ${newIds.length} new Gmail message${newIds.length === 1 ? "" : "s"}`,
      `${added} alert${added === 1 ? "" : "s"} added`,
    ];
    if (unreadable > 0) parts.push(`${unreadable} couldn't be read`);
    if (accepted > 0) parts.push(`${accepted} auto-accepted`);
    return {
      ok: true,
      skipped: false,
      message: `${parts.join(", ")}.`,
      checked: newIds.length,
      added,
      unreadable,
      accepted,
    };
  } catch (error) {
    if (error instanceof GmailReconnectRequiredError) {
      await markGmailRevoked(error.message);
      return skipped(error.message, true);
    }
    if (error instanceof GmailApiError && error.status === 401) {
      const message = "Gmail access was revoked. Reconnect Gmail.";
      await markGmailRevoked(message);
      return skipped(message, true);
    }
    const message =
      error instanceof GmailApiError || error instanceof GmailOAuthError
        ? error.message
        : error instanceof Error
          ? error.message
          : String(error);
    await updateGmailSettings({ lastSyncError: message.slice(0, 500) }).catch(() => undefined);
    return {
      ok: false,
      skipped: false,
      message: `Gmail sync failed: ${message}`,
      checked: 0,
      added: 0,
      unreadable: 0,
      accepted: 0,
    };
  }
}
