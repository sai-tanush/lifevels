import {
  GmailReconnectRequiredError,
  GmailRevokedError,
  refreshGmailAccessToken,
  type FetchLike,
} from "./client";
import { isGmailConfigured } from "./config";
import { loadGmailTokens, saveGmailTokens } from "./store";

export async function getGmailAccessToken(options: {
  fetchImpl?: FetchLike;
  now?: Date;
} = {}): Promise<string | null> {
  if (!isGmailConfigured()) return null;
  const tokens = await loadGmailTokens();
  if (!tokens || (!tokens.access_token && !tokens.refresh_token)) return null;
  const nowMs = options.now?.getTime() ?? Date.now();
  const fresh = tokens.access_token && (!tokens.expiry_date || tokens.expiry_date > nowMs + 60_000);
  if (fresh && tokens.access_token) return tokens.access_token;
  if (!tokens.refresh_token) throw new GmailReconnectRequiredError("Gmail access expired. Reconnect Gmail.");
  try {
    const refreshed = await refreshGmailAccessToken(
      tokens.refresh_token,
      options.fetchImpl ?? fetch,
      nowMs,
    );
    const merged = {
      ...tokens,
      ...refreshed,
      refresh_token: refreshed.refresh_token || tokens.refresh_token,
    };
    await saveGmailTokens(merged);
    if (!merged.access_token) throw new GmailReconnectRequiredError("Gmail access expired. Reconnect Gmail.");
    return merged.access_token;
  } catch (error) {
    if (error instanceof GmailRevokedError) {
      throw new GmailReconnectRequiredError("Gmail access was revoked. Reconnect Gmail.");
    }
    throw error;
  }
}

/** Forces a token refresh after a Gmail API 401. */
export async function refreshGmailAfterUnauthorized(options: {
  fetchImpl?: FetchLike;
  now?: Date;
} = {}): Promise<string> {
  const tokens = await loadGmailTokens();
  if (!tokens?.refresh_token) {
    throw new GmailReconnectRequiredError("Gmail access was revoked. Reconnect Gmail.");
  }
  const nowMs = options.now?.getTime() ?? Date.now();
  try {
    const refreshed = await refreshGmailAccessToken(tokens.refresh_token, options.fetchImpl ?? fetch, nowMs);
    const merged = {
      ...tokens,
      ...refreshed,
      refresh_token: refreshed.refresh_token || tokens.refresh_token,
    };
    await saveGmailTokens(merged);
    if (!merged.access_token) throw new GmailReconnectRequiredError("Gmail access expired. Reconnect Gmail.");
    return merged.access_token;
  } catch (error) {
    if (error instanceof GmailRevokedError) {
      throw new GmailReconnectRequiredError("Gmail access was revoked. Reconnect Gmail.");
    }
    throw error;
  }
}
