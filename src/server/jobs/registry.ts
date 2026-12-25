import { todayISO } from "@/lib/dates";
import type { UserDb } from "@/server/db/context";
import { syncGoogleCalendar } from "@/server/integrations/google/sync";
import { syncStrava } from "@/server/integrations/strava";
import { formatBytes } from "@/lib/format-bytes";
import { runBackup } from "./backups";
import { runHooks } from "./hooks";
import { runReminders } from "./reminders";

/** Global cron timezone; per-user jobs still use each user's own timezone for "today". */
export const SCHEDULER_TIMEZONE = "Asia/Kolkata";

export type JobResult = string | void;

export type JobContext = {
  now: Date;
  /** Local date (YYYY-MM-DD) for this user/run. */
  date: string;
  timezone: string;
  userId: string | null;
  userDb: UserDb;
};

export type JobFn = (context?: JobContext) => JobResult | Promise<JobResult>;

export type JobOptions = {
  /** Run once per active user inside that user's database scope. */
  perUser?: boolean;
  /** "HH:mm" local target for hourly triggers; users run within the hour after it. */
  localTime?: string;
};

export type JobDef = {
  name: string;
  cron: string;
  timezone: string;
  fn: JobFn;
  perUser: boolean;
  localTime: string | null;
};

const jobs = new Map<string, JobDef>();

export function registerJob(
  name: string,
  cron: string,
  fn: JobFn,
  timezone: string = SCHEDULER_TIMEZONE,
  options: JobOptions = {},
): void {
  if (jobs.has(name)) {
    console.warn(`[jobs] Replacing already registered job "${name}".`);
  }
  jobs.set(name, {
    name,
    cron,
    fn,
    timezone,
    perUser: options.perUser ?? false,
    localTime: options.localTime ?? null,
  });
}

export function getJobs(): JobDef[] {
  return Array.from(jobs.values());
}

export function getJob(name: string): JobDef | undefined {
  return jobs.get(name);
}

registerJob("nightly-backup", "30 2 * * *", async () => {
  const result = await runBackup();
  const pruned = result.pruned.length > 0 ? `, pruned ${result.pruned.length}` : "";
  return `backup ${result.date}/ (system ${formatBytes(result.systemSize)}, ${result.users.length} user db(s) ${formatBytes(result.usersSize)}, total ${formatBytes(result.totalSize)}${pruned})`;
});

// Hourly triggers check each user's own timezone for the 00:05 local rollover.
registerJob(
  "daily-rollover",
  "*/10 * * * *",
  async (context) => {
    const date = context?.date ?? todayISO();
    const result = await runHooks("dailyRollover", { date });
    if (result.failed > 0) {
      throw new Error(`${result.failed} hook(s) failed: ${result.errors.join("; ")}`);
    }
    return `rollover ${date}: ${result.ran} hook(s)`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true, localTime: "00:05" },
);

// Hourly triggers check each user's own timezone for the 23:59 local day end.
registerJob(
  "quest-resolve",
  "*/10 * * * *",
  async (context) => {
    const date = context?.date ?? todayISO();
    const result = await runHooks("dayEnd", { date });
    if (result.failed > 0) {
      throw new Error(`${result.failed} hook(s) failed: ${result.errors.join("; ")}`);
    }
    return `dayEnd ${date}: ${result.ran} hook(s)`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true, localTime: "23:59" },
);

registerJob(
  "calendar-sync",
  "*/15 * * * *",
  async () => {
    const result = await syncGoogleCalendar();
    if (!result.ok && !result.skipped) {
      throw new Error(result.message);
    }
    return result.message;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true },
);

registerJob(
  "strava-sync",
  "*/30 * * * *",
  async () => {
    const result = await syncStrava();
    if (!result.ok && !result.skipped) {
      throw new Error(result.message);
    }
    return result.message;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true },
);

registerJob(
  "gmail-alerts-sync",
  "*/10 * * * *",
  async () => {
    const { isGmailAlertsEnabled } = await import("@/server/integrations/gmail/config");
    if (!isGmailAlertsEnabled()) return "skipped: Gmail alerts are off";
    const { syncGmailAlerts } = await import("@/server/integrations/gmail/sync");
    const result = await syncGmailAlerts();
    if (!result.ok && !result.skipped) {
      throw new Error(result.message);
    }
    return result.message;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true },
);

registerJob(
  "reminders",
  "* * * * *",
  async (context) => runReminders(context?.now, context),
  SCHEDULER_TIMEZONE,
  { perUser: true },
);

registerJob(
  "mf-nav-refresh",
  "0 8 * * *",
  async () => {
    const { refreshMutualFundNavs } = await import("@/server/services/cas/nav");
    const result = await refreshMutualFundNavs();
    if (!result.enabled) return "skipped: NAV refresh is off";
    return result.message;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true },
);

registerJob(
  "email-outbox",
  "* * * * *",
  async () => {
    const { isEmailConfigured, processEmailOutbox } = await import("@/server/email");
    if (!isEmailConfigured()) return "skipped: email is off";
    const result = await processEmailOutbox();
    return `sent ${result.sent}, failed ${result.failed}`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: false },
);

registerJob(
  "agent-actions-cleanup",
  "20 3 * * *",
  async () => {
    const { cleanupAgentActions } = await import("@/server/agent/actions");
    const result = await cleanupAgentActions();
    return `expired ${result.expired} proposal(s), deleted ${result.deleted} old action(s)`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true },
);

registerJob(
  "agent-messages-cleanup",
  "25 3 * * *",
  async () => {
    const { cleanupAgentMessages } = await import("@/server/agent/messages");
    const result = await cleanupAgentMessages();
    return `deleted ${result.deleted} old chat message(s)`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: true },
);

registerJob(
  "auth-purge",
  "15 3 * * *",
  async () => {
    const { purgeAuthTokens } = await import("@/server/system/auth-tokens");
    const { purgeOldAuthAttempts } = await import("@/server/system/auth-attempts");
    const now = new Date();
    const tokens = purgeAuthTokens(now);
    const attempts = purgeOldAuthAttempts(now);
    return `purged ${tokens} token(s), ${attempts} attempt(s)`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: false },
);

registerJob(
  "account-purge",
  "*/10 * * * *",
  async () => {
    const { purgeDueAccountDeletions } = await import("@/server/system/account-deletion");
    const result = await purgeDueAccountDeletions();
    const failed = result.failed > 0 ? `, ${result.failed} failed` : "";
    return `purged ${result.purged} account(s)${failed}`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: false },
);

registerJob(
  "admin-retention",
  "45 3 * * *",
  async () => {
    const { purgeAdminRetention } = await import("@/server/admin/retention");
    const result = purgeAdminRetention();
    return `purged ${result.loginEvents} login event(s), ${result.presence} presence row(s), ${result.activityEvents} activity event(s), ${result.activityDaily} activity daily row(s), ${result.errors} resolved error(s), ${result.agentRuns} agent run(s)`;
  },
  SCHEDULER_TIMEZONE,
  { perUser: false },
);
