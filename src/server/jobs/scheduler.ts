import { randomUUID } from "node:crypto";
import cron, { type ScheduledTask } from "node-cron";
import { desc, eq } from "drizzle-orm";
import { formatInTimeZone } from "@/lib/dates";
import { captureServerError } from "@/server/admin/errors/capture";
import { forEachUserDb, getUserDb, type UserDb } from "@/server/db/context";
import { jobRuns } from "@/server/db/schema";
import { getAppSettings } from "@/server/settings";
import {
  recordSystemJobFinished,
  recordSystemJobStarted,
  systemJobStatusForResult,
} from "@/server/admin/system/job-runs";
import { getJob, getJobs, type JobContext, type JobDef, type JobResult } from "./registry";
import { localTargetDue, parseLocalTime, safeTimeZone } from "./schedule";
import { registerReminderHooks } from "./reminders";
import { registerModuleHooks } from "./module-hooks";

type SchedulerState = {
  started: boolean;
  tasks: ScheduledTask[];
};

type SchedulerGlobal = typeof globalThis & {
  __plannerScheduler?: SchedulerState;
};

const globalForScheduler = globalThis as SchedulerGlobal;
const capturedJobErrors = new WeakSet<object>();

function captureJobError(error: unknown, jobName: string, userId?: string | null): void {
  if (error && typeof error === "object") {
    if (capturedJobErrors.has(error)) return;
    capturedJobErrors.add(error);
  }
  captureServerError(error, { source: "job", route: jobName, userId: userId ?? null });
}

/** Extracts the local date recorded by a local-date job run. */
export function jobRunLocalDate(message: string | null | undefined): string | null {
  if (!message) return null;
  const marked = /\bdate=(\d{4}-\d{2}-\d{2})\b/.exec(message);
  if (marked) return marked[1];
  // Runs written before multi-user used "rollover YYYY-MM-DD" / "dayEnd YYYY-MM-DD".
  const legacy = /^(?:rollover|dayEnd)\s+(\d{4}-\d{2}-\d{2})\b/.exec(message.trim());
  return legacy ? legacy[1] : null;
}

export const RECENT_RUNNING_JOB_MS = 15 * 60 * 1000;

async function hasRunForLocalDate(
  db: UserDb["db"],
  jobName: string,
  date: string,
  now: Date,
): Promise<boolean> {
  const rows = await db
    .select({
      message: jobRuns.message,
      status: jobRuns.status,
      startedAt: jobRuns.startedAt,
    })
    .from(jobRuns)
    .where(eq(jobRuns.jobName, jobName))
    .orderBy(desc(jobRuns.startedAt))
    .limit(200);
  const cutoff = now.getTime() - RECENT_RUNNING_JOB_MS;
  return rows.some((row) => {
    if (jobRunLocalDate(row.message) !== date) return false;
    if (row.status === "success") return true;
    return row.status === "running" && row.startedAt.getTime() >= cutoff;
  });
}

function runMessage(date: string, result: JobResult | null): string | null {
  const text = result ? String(result) : "";
  if (!date) return text ? text.slice(0, 1000) : null;
  const prefix = `date=${date}`;
  return text ? `${prefix} ${text}`.slice(0, 1000) : prefix;
}

async function runRecordedJob(
  job: JobDef,
  userDb: UserDb,
  now: Date,
  date: string,
  timezone: string,
): Promise<void> {
  const db = userDb.db;
  const runId = randomUUID();
  const startedAt = now;
  const wallStart = Date.now();
  const context: JobContext = {
    now,
    date,
    timezone,
    userId: userDb.userId,
    userDb,
  };
  const systemRunId = recordSystemJobStarted({
    id: runId,
    jobName: job.name,
    userId: userDb.userId,
    startedAt,
  });

  await db
    .insert(jobRuns)
    .values({
      id: runId,
      jobName: job.name,
      startedAt,
      status: "running",
      message: runMessage(date, null),
    })
    .run();

  try {
    const result = await job.fn(context);
    const durationMs = Date.now() - wallStart;
    const finishedAt = new Date(now.getTime() + durationMs);
    await db
      .update(jobRuns)
      .set({
        finishedAt,
        status: "success",
        message: runMessage(date, result),
        durationMs,
      })
      .where(eq(jobRuns.id, runId))
      .run();
    recordSystemJobFinished({
      id: systemRunId,
      status: systemJobStatusForResult(result),
      finishedAt,
      message: result ?? "",
    });
  } catch (error) {
    const durationMs = Date.now() - wallStart;
    const finishedAt = new Date(now.getTime() + durationMs);
    const message = error instanceof Error ? error.message : String(error);
    await db
      .update(jobRuns)
      .set({
        finishedAt,
        status: "error",
        message: runMessage(date, `failed: ${message}`),
        durationMs,
      })
      .where(eq(jobRuns.id, runId))
      .run();
    captureJobError(error, job.name, userDb.userId);
    recordSystemJobFinished({
      id: systemRunId,
      status: "error",
      finishedAt,
      message,
    });
    throw error;
  }
}

async function executeGlobalJob(job: JobDef, now: Date): Promise<void> {
  const userDb = await getUserDb();
  let timezone = "Asia/Kolkata";
  try {
    timezone = safeTimeZone((await getAppSettings()).timezone);
  } catch {
    // fall back to the global timezone
  }
  const date = formatInTimeZone(now, timezone);
  try {
    await runRecordedJob(job, userDb, now, date, timezone);
  } catch (error) {
    captureJobError(error, job.name);
    console.error(`[jobs] ${job.name} failed:`, error);
  }
}

async function executePerUserJob(job: JobDef, now: Date): Promise<void> {
  const target = job.localTime ? parseLocalTime(job.localTime) : null;
  if (job.localTime && !target) {
    console.error(`[jobs] Invalid localTime "${job.localTime}" for job "${job.name}".`);
    return;
  }

  await forEachUserDb(async (userDb) => {
    const { timezone: rawTimezone } = await getAppSettings();
    const timezone = safeTimeZone(rawTimezone);

    let date: string;
    if (target) {
      const due = localTargetDue(now, timezone, target);
      if (!due) return;
      date = due.date;
      if (await hasRunForLocalDate(userDb.db, job.name, date, now)) return;
    } else {
      date = formatInTimeZone(now, timezone);
    }

    // Errors are recorded in this user's job_runs, then rethrown so
    // forEachUserDb logs them and moves on to the next user.
    await runRecordedJob(job, userDb, now, date, timezone);
  });
}

export async function executeJob(name: string, now: Date = new Date()): Promise<void> {
  const job = getJob(name);
  if (!job) {
    console.error(`[jobs] Unknown job "${name}".`);
    return;
  }
  if (job.perUser) {
    await executePerUserJob(job, now);
  } else {
    await executeGlobalJob(job, now);
  }
}

export async function runJobNow(name: string, now: Date = new Date()): Promise<void> {
  await executeJob(name, now);
}

export function startScheduler(): void {
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  if (globalForScheduler.__plannerScheduler?.started) return;

  registerReminderHooks();
  registerModuleHooks();
  const tasks: ScheduledTask[] = [];
  for (const job of getJobs()) {
    const task = cron.schedule(
      job.cron,
      () => {
        void executeJob(job.name).catch((error) => {
          captureJobError(error, job.name);
          console.error(`[jobs] ${job.name} failed:`, error);
        });
      },
      { timezone: job.timezone, name: job.name, noOverlap: true },
    );
    tasks.push(task);
  }
  globalForScheduler.__plannerScheduler = { started: true, tasks };
  console.log(`[jobs] Scheduler started with ${tasks.length} job(s).`);
}

export function stopScheduler(): void {
  const state = globalForScheduler.__plannerScheduler;
  if (!state) return;
  for (const task of state.tasks) {
    task.stop();
  }
  globalForScheduler.__plannerScheduler = { started: false, tasks: [] };
}
