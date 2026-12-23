import { getJobs } from "@/server/jobs/registry";
import { countSystemJobFailuresSince, getLatestSystemJobRun } from "./job-runs";

const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export type JobOverviewRow = {
  name: string;
  cron: string;
  timezone: string;
  perUser: boolean;
  localTime: string | null;
  lastRun: {
    startedAt: Date;
    finishedAt: Date | null;
    status: string;
    message: string;
  } | null;
  failures7d: number;
};

/** Every registered job with its last system run and errors in the last 7 days. */
export function getJobsOverview(now: Date = new Date()): JobOverviewRow[] {
  const since = new Date(now.getTime() - SEVEN_DAYS_MS);
  return getJobs().map((job) => {
    const last = getLatestSystemJobRun(job.name);
    return {
      name: job.name,
      cron: job.cron,
      timezone: job.timezone,
      perUser: job.perUser,
      localTime: job.localTime,
      lastRun: last
        ? {
            startedAt: last.startedAt,
            finishedAt: last.finishedAt,
            status: last.status,
            message: last.messageRedacted,
          }
        : null,
      failures7d: countSystemJobFailuresSince(job.name, since),
    };
  });
}
