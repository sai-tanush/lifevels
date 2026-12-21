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
  type FetchLike,
  type StravaAthlete,
  type StravaSubscriptionResult,
} from "./client";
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
