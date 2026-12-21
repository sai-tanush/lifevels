import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-jobs-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.BACKUP_DIR = path.join(tmpDir, "backups");
process.env.SIGNUP_MODE = "open";

type ContextModule = typeof import("@/server/db/context");
type SchedulerModule = typeof import("./scheduler");
type RegistryModule = typeof import("./registry");
type SystemClientModule = typeof import("@/server/system/client");
type SystemSchemaModule = typeof import("@/server/system/schema");
type LegacyClientModule = typeof import("@/server/db/client");

let context: ContextModule;
let scheduler: SchedulerModule;
let registry: RegistryModule;
let systemClient: SystemClientModule;
let systemSchema: SystemSchemaModule;
let legacyClient: LegacyClientModule;
let userA: ReturnType<ContextModule["openUserDb"]>;
let userB: ReturnType<ContextModule["openUserDb"]>;

function winDates(sqlite: ReturnType<ContextModule["openUserDb"]>["sqlite"]): string[] {
  return (
    sqlite.prepare("select date from wins order by date").all() as Array<{ date: string }>
  ).map((row) => row.date);
}

function jobRows(sqlite: ReturnType<ContextModule["openUserDb"]>["sqlite"]) {
  return sqlite
    .prepare("select job_name as jobName, status, message from job_runs order by started_at")
    .all() as Array<{ jobName: string; status: string; message: string | null }>;
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  systemClient = await import("@/server/system/client");
  systemSchema = await import("@/server/system/schema");
  context = await import("@/server/db/context");
  legacyClient = await import("@/server/db/client");
  registry = await import("./registry");
  scheduler = await import("./scheduler");

  const usersDir = process.env.USERS_DIR!;
  systemClient.systemDb
    .insert(systemSchema.users)
    .values([
      {
        id: "job-user-a",
        email: "job-a@example.com",
        dbPath: path.join(usersDir, "job-user-a.db"),
        role: "member",
        status: "active",
      },
      {
        id: "job-user-b",
        email: "job-b@example.com",
        dbPath: path.join(usersDir, "job-user-b.db"),
        role: "member",
        status: "active",
      },
    ])
    .run();

  userA = context.openUserDb("job-user-a");
  userB = context.openUserDb("job-user-b");
  userA.sqlite
    .prepare("insert or replace into settings (key, value) values ('timezone', ?)")
    .run("Asia/Kolkata");
  userB.sqlite
    .prepare("insert or replace into settings (key, value) values ('timezone', ?)")
    .run("America/New_York");

  registry.registerJob(
    "test-local-rollover",
    "0 * * * *",
    async (ctx) => {
      if (!ctx) return;
      ctx.userDb.sqlite
        .prepare("insert into wins (id, date, text) values (?, ?, ?)")
        .run(randomUUID(), ctx.date, `rollover ${ctx.timezone}`);
      return `rollover ${ctx.date}`;
    },
    registry.SCHEDULER_TIMEZONE,
    { perUser: true, localTime: "00:05" },
  );

  registry.registerJob(
    "test-daily-date",
    "0 * * * *",
    async (ctx) => {
      if (!ctx) return;
      ctx.userDb.sqlite
        .prepare("insert into wins (id, date, text) values (?, ?, ?)")
        .run(randomUUID(), ctx.date, ctx.timezone);
      return ctx.date;
    },
    registry.SCHEDULER_TIMEZONE,
    { perUser: true },
  );

  registry.registerJob(
    "test-isolation",
    "0 * * * *",
    async (ctx) => {
      if (!ctx) return;
      if (ctx.userId === "job-user-a") throw new Error("boom for user a");
      ctx.userDb.sqlite
        .prepare("insert into wins (id, date, text) values (?, ?, ?)")
        .run(randomUUID(), ctx.date, "survived");
      return "ok";
    },
    registry.SCHEDULER_TIMEZONE,
    { perUser: true },
  );
});

beforeEach(() => {
  for (const user of [userA, userB]) {
    user.sqlite.prepare("delete from wins").run();
    user.sqlite.prepare("delete from job_runs").run();
  }
});

afterAll(async () => {
  context.closeAllUserDbs();
  try {
    legacyClient.sqlite.close();
  } catch {
    // already closed
  }
  try {
    systemClient.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("per-user job loop", () => {
  it("runs each user once for their own local 00:05 and never twice for the same date", async () => {
    const kolkataMidnight = new Date("2026-12-21T00:10:00+05:30");
    await scheduler.executeJob("test-local-rollover", kolkataMidnight);

    expect(winDates(userA.sqlite)).toEqual(["2026-12-21"]);
    expect(winDates(userB.sqlite)).toEqual([]);
    expect(jobRows(userA.sqlite)).toHaveLength(1);
    expect(jobRows(userA.sqlite)[0]).toMatchObject({
      jobName: "test-local-rollover",
      status: "success",
    });
    expect(jobRows(userA.sqlite)[0].message).toContain("date=2026-12-21");
    expect(jobRows(userB.sqlite)).toHaveLength(0);

    await scheduler.executeJob("test-local-rollover", kolkataMidnight);
    expect(winDates(userA.sqlite)).toEqual(["2026-12-21"]);
    expect(jobRows(userA.sqlite)).toHaveLength(1);

    const newYorkMidnight = new Date("2026-12-21T00:10:00-05:00");
    await scheduler.executeJob("test-local-rollover", newYorkMidnight);
    expect(winDates(userB.sqlite)).toEqual(["2026-12-21"]);
    expect(jobRows(userB.sqlite)).toHaveLength(1);
    expect(jobRows(userB.sqlite)[0].message).toContain("date=2026-12-21");
    expect(winDates(userA.sqlite)).toEqual(["2026-12-21"]);
    expect(jobRows(userA.sqlite)).toHaveLength(1);
  });

  it("gives each user their own local today for non-deferred jobs", async () => {
    const instant = new Date("2026-12-21T04:00:00Z");
    await scheduler.executeJob("test-daily-date", instant);
    expect(winDates(userA.sqlite)).toEqual(["2026-12-21"]);
    expect(winDates(userB.sqlite)).toEqual(["2026-12-20"]);
  });

  it("records one user's failure in their job_runs and still runs the other users", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      await scheduler.executeJob("test-isolation", new Date("2026-12-21T04:00:00Z"));
    } finally {
      errorSpy.mockRestore();
    }

    const rowsA = jobRows(userA.sqlite);
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]).toMatchObject({ jobName: "test-isolation", status: "error" });
    expect(rowsA[0].message).toContain("boom for user a");
    expect(rowsA[0].message).toContain("date=2026-12-21");

    const rowsB = jobRows(userB.sqlite);
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0]).toMatchObject({ jobName: "test-isolation", status: "success" });
    expect(winDates(userB.sqlite)).toEqual(["2026-12-20"]);
    expect(winDates(userA.sqlite)).toEqual([]);
  });
});
