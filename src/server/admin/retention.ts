import { purgeActivityBefore } from "./activity/record";
import { AGENT_RUN_RETENTION_DAYS, purgeAgentRunsBefore } from "./agent/record";
import { purgeResolvedErrorsBefore } from "./errors/record";
import { purgeLoginEventsBefore } from "./login-events";
import { purgePresenceBefore } from "./presence";

export const LOGIN_EVENT_RETENTION_DAYS = 180;
export const PRESENCE_RETENTION_DAYS = 30;
export const ACTIVITY_EVENT_RETENTION_DAYS = 90;
export const RESOLVED_ERROR_RETENTION_DAYS = 30;
export { AGENT_RUN_RETENTION_DAYS };

const DAY_MS = 24 * 60 * 60 * 1000;

export type AdminRetentionResult = {
  loginEvents: number;
  presence: number;
  activityEvents: number;
  activityDaily: number;
  errors: number;
  agentRuns: number;
};

/**
 * Daily retention: login events older than 180 days, presence rows older than
 * 30 days, activity and agent run metadata older than 90 days and errors
 * resolved more than 30 days ago are deleted. Admin audit rows and unresolved
 * errors are kept.
 */
export function purgeAdminRetention(now: Date = new Date()): AdminRetentionResult {
  const loginCutoff = new Date(now.getTime() - LOGIN_EVENT_RETENTION_DAYS * DAY_MS);
  const presenceCutoff = new Date(now.getTime() - PRESENCE_RETENTION_DAYS * DAY_MS);
  const activityCutoff = new Date(now.getTime() - ACTIVITY_EVENT_RETENTION_DAYS * DAY_MS);
  const errorCutoff = new Date(now.getTime() - RESOLVED_ERROR_RETENTION_DAYS * DAY_MS);
  const agentRunCutoff = new Date(now.getTime() - AGENT_RUN_RETENTION_DAYS * DAY_MS);
  const activity = purgeActivityBefore(activityCutoff);
  return {
    loginEvents: purgeLoginEventsBefore(loginCutoff),
    presence: purgePresenceBefore(presenceCutoff),
    activityEvents: activity.events,
    activityDaily: activity.daily,
    errors: purgeResolvedErrorsBefore(errorCutoff),
    agentRuns: purgeAgentRunsBefore(agentRunCutoff),
  };
}
