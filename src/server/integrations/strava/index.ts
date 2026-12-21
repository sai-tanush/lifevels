export {
  STRAVA_PROVIDER,
  STRAVA_SCOPES,
  isStravaConfigured,
  isStravaWebhookConfigured,
  getStravaEnv,
  resolveStravaRedirectUri,
} from "./config";
export {
  buildStravaAuthUrl,
  exchangeStravaCode,
  refreshStravaTokens,
  getAuthorizedStrava,
  fetchStravaActivity,
  fetchStravaActivitiesAfter,
  ensureStravaSubscription,
  normalizeStravaActivity,
  checkStravaAccessToken,
  type FetchLike,
  type StravaAccessTokenStatus,
  type StravaAthlete,
  type StravaSubscriptionResult,
} from "./client";
export {
  STRAVA_SUBSCRIPTION_ID_KEY,
  getStoredStravaSubscriptionId,
  setStoredStravaSubscriptionId,
  clearStoredStravaSubscriptionId,
} from "./system-settings";
export {
  STRAVA_WEBHOOK_WINDOW_MS,
  STRAVA_WEBHOOK_MAX_EVENTS,
  checkStravaWebhookRateLimit,
  getWebhookClientIp,
  resetStravaWebhookRateLimit,
  type RateLimitResult,
} from "./rate-limit";
export {
  getStravaIntegrationRow,
  loadStravaTokens,
  saveStravaTokens,
  getStravaSettings,
  updateStravaSettings,
  deleteStravaIntegration,
  type StravaTokens,
  type StravaSettings,
} from "./store";
export {
  findStravaDuplicates,
  mergeStravaDuplicate,
  getStravaImportedWorkoutIds,
  disconnectStrava,
  deauthorizeStravaForUser,
  importStravaActivity,
  deleteStravaActivity,
  countStravaActivities,
  listStravaExternalActivities,
  isPossibleDuplicate,
  type StravaDuplicate,
  type ImportResult,
} from "./service";
export { syncStrava, type StravaSyncResult } from "./sync";
export {
  verifyWebhookChallenge,
  parseStravaWebhookEvent,
  isDeauthorizationEvent,
  handleStravaWebhookEvent,
  type StravaWebhookEvent,
  type StravaWebhookResult,
} from "./webhook";
export { getStravaConnectionStatus, type StravaConnectionStatus } from "./status";
export {
  mapStravaActivity,
  formatSportName,
  trackerMatchKey,
  stravaSourceId,
  type StravaActivityKind,
  type StravaMapping,
} from "./mapping";
export {
  findUserIdByExternalIdentity,
  saveExternalIdentity,
  deleteExternalIdentity,
  deleteExternalIdentitiesForUser,
} from "./identities";
export type { StravaActivity } from "./types";
