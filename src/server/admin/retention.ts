import { purgeLoginEventsBefore } from "./login-events";
import { purgePresenceBefore } from "./presence";
import { AGENT_RUN_RETENTION_DAYS, purgeAgentRunsBefore } from "./agent/record";

export const LOGIN_EVENT_RETENTION_DAYS = 180;
export const PRESENCE_RETENTION_DAYS = 30;
export { AGENT_RUN_RETENTION_DAYS };

const DAY_MS = 24 * 60 * 60 * 1000;

export type AdminRetentionResult = {
  loginEvents: number;
  presence: number;
  agentRuns: number;
};

/**
 * Daily retention: login events older than 180 days, presence rows older
 * than 30 days and agent run metadata older than 90 days are deleted. Admin
 * audit rows are kept forever.
 */
export function purgeAdminRetention(now: Date = new Date()): AdminRetentionResult {
  const loginCutoff = new Date(now.getTime() - LOGIN_EVENT_RETENTION_DAYS * DAY_MS);
  const presenceCutoff = new Date(now.getTime() - PRESENCE_RETENTION_DAYS * DAY_MS);
  const agentRunCutoff = new Date(now.getTime() - AGENT_RUN_RETENTION_DAYS * DAY_MS);
  return {
    loginEvents: purgeLoginEventsBefore(loginCutoff),
    presence: purgePresenceBefore(presenceCutoff),
    agentRuns: purgeAgentRunsBefore(agentRunCutoff),
  };
}
