export {
  GMAIL_PROVIDER,
  GMAIL_SCOPE,
  GMAIL_SCOPES,
  GMAIL_CALLBACK_PATH,
  getGmailEnv,
  isGmailAlertsEnabled,
  isGmailConfigured,
  canUseGmailAlerts,
  resolveGmailRedirectUri,
} from "./config";
export { getGmailAccess, requireGmailAlertsAccess, GmailAlertsAccessError, type GmailAccess } from "./access";
export {
  getGmailIntegrationRow,
  saveGmailTokens,
  loadGmailTokens,
  getGmailSettings,
  updateGmailSettings,
  markGmailRevoked,
  deleteGmailIntegration,
  type GmailTokens,
  type GmailAlertSettings,
} from "./store";
export {
  createPkcePair,
  buildGmailAuthUrl,
  exchangeGmailCode,
  refreshGmailAccessToken,
  listGmailMessageIds,
  fetchGmailProfileEmail,
  getGmailMessage,
  extractSenderAddress,
  GmailOAuthError,
  GmailRevokedError,
  GmailReconnectRequiredError,
  GmailApiError,
  type GmailAlertMessage,
  type FetchLike,
} from "./client";
export { getGmailAccessToken, refreshGmailAfterUnauthorized } from "./auth";
export { syncGmailAlerts, type GmailSyncResult } from "./sync";
export { getGmailConnectionStatus, type GmailConnectionStatus } from "./status";
