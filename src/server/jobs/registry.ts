import { todayISO } from "@/lib/dates";
import { syncGoogleCalendar } from "@/server/integrations/google/sync";
import { runBackup } from "./backups";
import { runHooks } from "./hooks";
import { runReminders } from "./reminders";

export const SCHEDULER_TIMEZONE = "Asia/Kolkata";

export type JobResult = string | void;
export type JobFn = () => JobResult | Promise<JobResult>;

export type JobDef = {
  name: string;
  cron: string;
  timezone: string;
  fn: JobFn;
};

const jobs = new Map<string, JobDef>();

export function registerJob(
  name: string,
  cron: string,
  fn: JobFn,
  timezone: string = SCHEDULER_TIMEZONE,
): void {
  if (jobs.has(name)) {
    console.warn(`[jobs] Replacing already registered job "${name}".`);
  }
  jobs.set(name, { name, cron, fn, timezone });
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
  return `backup ${result.filename} (${result.size} bytes${pruned})`;
});

registerJob("daily-rollover", "5 0 * * *", async () => {
  const date = todayISO("Asia/Kolkata");
  const result = await runHooks("dailyRollover", { date });
  if (result.failed > 0) {
    throw new Error(`${result.failed} hook(s) failed: ${result.errors.join("; ")}`);
  }
  return `rollover ${date}: ${result.ran} hook(s)`;
});

registerJob("quest-resolve", "59 23 * * *", async () => {
  const date = todayISO("Asia/Kolkata");
  const result = await runHooks("dayEnd", { date });
  if (result.failed > 0) {
    throw new Error(`${result.failed} hook(s) failed: ${result.errors.join("; ")}`);
  }
  return `dayEnd ${date}: ${result.ran} hook(s)`;
});

registerJob("calendar-sync", "*/15 * * * *", async () => {
  const result = await syncGoogleCalendar();
  if (!result.ok && !result.skipped) {
    throw new Error(result.message);
  }
  return result.message;
});

registerJob("reminders", "* * * * *", async () => runReminders());
