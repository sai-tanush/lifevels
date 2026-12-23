import { purgeActivityBefore } from "./activity/record";
import { purgeLoginEventsBefore } from "./login-events";
import { purgePresenceBefore } from "./presence";

export const LOGIN_EVENT_RETENTION_DAYS = 180;
export const PRESENCE_RETENTION_DAYS = 30;
export const ACTIVITY_EVENT_RETENTION_DAYS = 90;

const DAY_MS = 24 * 60 * 60 * 1000;

export type AdminRetentionResult = {
  loginEvents: number;
  presence: number;
  activityEvents: number;
  activityDaily: number;
};

/**
 * Daily retention: login events older than 180 days, presence rows older
 * than 30 days and activity metadata older than 90 days are deleted. Admin
 * audit rows are kept forever.
 */
export function purgeAdminRetention(now: Date = new Date()): AdminRetentionResult {
  const loginCutoff = new Date(now.getTime() - LOGIN_EVENT_RETENTION_DAYS * DAY_MS);
  const presenceCutoff = new Date(now.getTime() - PRESENCE_RETENTION_DAYS * DAY_MS);
  const activityCutoff = new Date(now.getTime() - ACTIVITY_EVENT_RETENTION_DAYS * DAY_MS);
  const activity = purgeActivityBefore(activityCutoff);
  return {
    loginEvents: purgeLoginEventsBefore(loginCutoff),
    presence: purgePresenceBefore(presenceCutoff),
    activityEvents: activity.events,
    activityDaily: activity.daily,
  };
}
