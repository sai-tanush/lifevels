import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-system-job-runs-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type JobRunsModule = typeof import("./job-runs");
type JobsModule = typeof import("./jobs");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type RegistryModule = typeof import("@/server/jobs/registry");
type SchedulerModule = typeof import("@/server/jobs/scheduler");
type ContextModule = typeof import("@/server/db/context");
type LegacyClientModule = typeof import("@/server/db/client");

let runs: JobRunsModule;
let jobs: JobsModule;
let schema: SchemaModule;
let client: ClientModule;
let registry: RegistryModule;
let scheduler: SchedulerModule;
let context: ContextModule;
let legacy: LegacyClientModule;

const DAY_MS = 24 * 60 * 60 * 1000;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  (await import("@/server/db/migrate")).runMigrations();
  runs = await import("./job-runs");
  jobs = await import("./jobs");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  registry = await import("@/server/jobs/registry");
  scheduler = await import("@/server/jobs/scheduler");
  context = await import("@/server/db/context");
  legacy = await import("@/server/db/client");

  registry.registerJob("test-sys-ok", "* * * * *", async () => {
    return "finished jane@example.com with abcdefghijklmnopqrstuvwxyz123456";
  });
  registry.registerJob("test-sys-skip", "* * * * *", async () => "skipped: feature is off");
  registry.registerJob("test-sys-fail", "* * * * *", async () => {
    throw new Error("boom for bob@example.com token abcdefghijklmnopqrstuvwxyz123456");
  });
  registry.registerJob("test-sys-never", "* * * * *", async () => "never run");
  registry.registerJob(
    "test-sys-peruser",
    "* * * * *",
    async (jobContext) => `ran for ${jobContext?.userId ?? "none"}`,
    registry.SCHEDULER_TIMEZONE,
    { perUser: true },
  );
});

beforeEach(() => {
  client.systemDb.delete(schema.jobRunsSystem).run();
  client.systemDb.delete(schema.users).run();
  legacy.sqlite.prepare("delete from job_runs").run();
});

afterAll(() => {
  context.closeAllUserDbs();
  legacy.sqlite.close();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function rowsFor(jobName: string) {
  return client.systemDb
    .select()
    .from(schema.jobRunsSystem)
    .where(eq(schema.jobRunsSystem.jobName, jobName))
    .all();
}

describe("job_runs_system writes from runRecordedJob", () => {
  it("records a success row with a redacted message", async () => {
    const now = new Date("2026-12-23T10:00:00Z");
    await scheduler.runJobNow("test-sys-ok", now);
    const rows = rowsFor("test-sys-ok");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      jobName: "test-sys-ok",
      userId: null,
      startedAt: now,
      status: "success",
      messageRedacted: "finished j***@example.com with [redacted]",
    });
    expect(rows[0].finishedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(rows[0])).not.toContain("jane@example.com");
    expect(JSON.stringify(rows[0])).not.toContain("abcdefghijklmnopqrstuvwxyz123456");
  });

  it("marks skipped results and records error rows without leaking raw values", async () => {
    const now = new Date("2026-12-23T11:00:00Z");
    await scheduler.runJobNow("test-sys-skip", now);
    expect(rowsFor("test-sys-skip")[0]).toMatchObject({
      status: "skipped",
      messageRedacted: "skipped: feature is off",
    });

    await scheduler.runJobNow("test-sys-fail", now);
    const failed = rowsFor("test-sys-fail");
    expect(failed).toHaveLength(1);
    expect(failed[0].status).toBe("error");
    expect(failed[0].finishedAt).toBeInstanceOf(Date);
    expect(failed[0].messageRedacted).toContain("boom for b***@example.com");
    expect(failed[0].messageRedacted).toContain("[redacted]");
    expect(failed[0].messageRedacted).not.toContain("bob@example.com");
    expect(failed[0].messageRedacted).not.toContain("abcdefghijklmnopqrstuvwxyz123456");
  });

  it("records the user id for per-user job runs", async () => {
    const userDbPath = path.join(process.env.USERS_DIR!, "test-sys-user.db");
    client.systemDb
      .insert(schema.users)
      .values({
        id: "test-sys-user",
        email: "member@example.com",
        dbPath: userDbPath,
        role: "member",
        status: "active",
      })
      .run();
    try {
      await scheduler.runJobNow("test-sys-peruser", new Date("2026-12-23T12:00:00Z"));
      const rows = rowsFor("test-sys-peruser");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        userId: "test-sys-user",
        status: "success",
        messageRedacted: "ran for test-sys-user",
      });
    } finally {
      context.closeAllUserDbs();
      client.systemDb.delete(schema.users).where(eq(schema.users.id, "test-sys-user")).run();
      for (const suffix of ["", "-wal", "-shm"]) {
        fs.rmSync(`${userDbPath}${suffix}`, { force: true });
      }
    }
  });

  it("truncates and redacts job messages", () => {
    expect(runs.redactJobMessage("word ".repeat(200))).toHaveLength(runs.JOB_MESSAGE_MAX_LENGTH);
    expect(runs.redactJobMessage("a".repeat(600))).toBe("[redacted]");
    expect(runs.redactJobMessage("  error\n\nfor   jane@example.com  ")).toBe(
      "error for j***@example.com",
    );
  });
});

describe("getJobsOverview", () => {
  it("lists every registered job with last run and failures in the last 7 days", async () => {
    const now = new Date("2026-12-23T12:00:00Z");
    await scheduler.runJobNow("test-sys-ok", new Date(now.getTime() - 2 * 60_000));
    await scheduler.runJobNow("test-sys-fail", new Date(now.getTime() - 60_000));

    // An old error is outside the 7-day failure window.
    client.systemDb
      .insert(schema.jobRunsSystem)
      .values({
        id: "old-failure",
        jobName: "test-sys-fail",
        startedAt: new Date(now.getTime() - 8 * DAY_MS),
        finishedAt: new Date(now.getTime() - 8 * DAY_MS),
        status: "error",
        messageRedacted: "old error",
      })
      .run();

    const overview = jobs.getJobsOverview(now);
    const names = overview.map((row) => row.name);
    expect(names).toContain("test-sys-ok");
    expect(names).toContain("test-sys-fail");
    expect(names).toContain("test-sys-never");

    const ok = overview.find((row) => row.name === "test-sys-ok");
    expect(ok).toMatchObject({
      cron: "* * * * *",
      perUser: false,
      failures7d: 0,
    });
    expect(ok?.lastRun?.status).toBe("success");

    const failed = overview.find((row) => row.name === "test-sys-fail");
    expect(failed?.failures7d).toBe(1);
    expect(failed?.lastRun?.status).toBe("error");
    expect(failed?.lastRun?.message).toContain("b***@example.com");

    const never = overview.find((row) => row.name === "test-sys-never");
    expect(never?.lastRun).toBeNull();
    expect(never?.failures7d).toBe(0);
  });
});
