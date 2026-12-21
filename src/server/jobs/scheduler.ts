import { randomUUID } from "node:crypto";
import cron, { type ScheduledTask } from "node-cron";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { jobRuns } from "@/server/db/schema";
import { getJob, getJobs } from "./registry";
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

export async function executeJob(name: string): Promise<void> {
  const db = await getDb();
  const job = getJob(name);
  if (!job) {
    console.error(`[jobs] Unknown job "${name}".`);
    return;
  }
  const runId = randomUUID();
  const startedAt = new Date();
  db.insert(jobRuns)
    .values({ id: runId, jobName: job.name, startedAt, status: "running" })
    .run();

  try {
    const result = await job.fn();
    const finishedAt = new Date();
    db.update(jobRuns)
      .set({
        finishedAt,
        status: "success",
        message: result ? String(result).slice(0, 1000) : null,
        durationMs: finishedAt.getTime() - startedAt.getTime(),
      })
      .where(eq(jobRuns.id, runId))
      .run();
  } catch (error) {
    const finishedAt = new Date();
    const message = error instanceof Error ? error.message : String(error);
    db.update(jobRuns)
      .set({
        finishedAt,
        status: "error",
        message: message.slice(0, 1000),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
      })
      .where(eq(jobRuns.id, runId))
      .run();
    console.error(`[jobs] ${name} failed:`, error);
  }
}

export async function runJobNow(name: string): Promise<void> {
  await executeJob(name);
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
        void executeJob(job.name);
      },
      { timezone: job.timezone, name: job.name, noOverlap: true },
    );
    tasks.push(task);
  }
  globalForScheduler.__plannerScheduler = { started: true, tasks };
  console.log(`[jobs] Scheduler started with ${tasks.length} job(s) in Asia/Kolkata.`);
}

export function stopScheduler(): void {
  const state = globalForScheduler.__plannerScheduler;
  if (!state) return;
  for (const task of state.tasks) {
    task.stop();
  }
  globalForScheduler.__plannerScheduler = { started: false, tasks: [] };
}
