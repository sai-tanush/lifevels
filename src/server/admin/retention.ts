import { purgeResolvedErrorsBefore } from "./errors/record";
import { purgeLoginEventsBefore } from "./login-events";
import { purgePresenceBefore } from "./presence";

export const LOGIN_EVENT_RETENTION_DAYS = 180;
export const PRESENCE_RETENTION_DAYS = 30;
export const RESOLVED_ERROR_RETENTION_DAYS = 30;

const DAY_MS = 24 * 60 * 60 * 1000;

export type AdminRetentionResult = {
  loginEvents: number;
  presence: number;
  errors: number;
};

/**
 * Daily retention: login events older than 180 days, presence rows older than
 * 30 days and resolved errors resolved more than 30 days ago are deleted.
 * Admin audit rows and unresolved errors are kept.
 */
export function purgeAdminRetention(now: Date = new Date()): AdminRetentionResult {
  const loginCutoff = new Date(now.getTime() - LOGIN_EVENT_RETENTION_DAYS * DAY_MS);
  const presenceCutoff = new Date(now.getTime() - PRESENCE_RETENTION_DAYS * DAY_MS);
  const errorCutoff = new Date(now.getTime() - RESOLVED_ERROR_RETENTION_DAYS * DAY_MS);
  return {
    loginEvents: purgeLoginEventsBefore(loginCutoff),
    presence: purgePresenceBefore(presenceCutoff),
    errors: purgeResolvedErrorsBefore(errorCutoff),
  };
}
