import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-system-core-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type CoreModule = typeof import("./actions-core");
type PolicyModule = typeof import("./signup-policy");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type RegistryModule = typeof import("@/server/jobs/registry");
type LegacyClientModule = typeof import("@/server/db/client");

let core: CoreModule;
let policy: PolicyModule;
let schema: SchemaModule;
let client: ClientModule;
let registry: RegistryModule;
let legacy: LegacyClientModule;

const ACTOR = "owner-1";

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  (await import("@/server/db/migrate")).runMigrations();
  core = await import("./actions-core");
  policy = await import("./signup-policy");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  registry = await import("@/server/jobs/registry");
  legacy = await import("@/server/db/client");

  registry.registerJob("test-core-job", "* * * * *", async () => "ran fine");
  registry.registerJob("test-core-peruser", "* * * * *", async () => "per user", "Asia/Kolkata", {
    perUser: true,
  });
});

beforeEach(() => {
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.jobRunsSystem).run();
  legacy.sqlite.prepare("delete from job_runs").run();
});

afterAll(() => {
  legacy.sqlite.close();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function auditRows(action?: string) {
  const rows = client.systemDb.select().from(schema.adminAudit).all();
  return action ? rows.filter((row) => row.action === action) : rows;
}

describe("system action core audit rows", () => {
  it("audits rate-limit clears with masked targets", () => {
    client.systemDb
      .insert(schema.authAttempts)
      .values({
        key: "login:email:jane@example.com",
        count: 10,
        windowStart: new Date(),
      })
      .run();
    const result = core.clearRateLimitsCore({
      actorId: ACTOR,
      ip: "203.0.113.42",
      scope: "email",
      value: "Jane@Example.com",
    });
    expect(result).toEqual({ ok: true, cleared: 1 });
    const rows = auditRows("system.rate_limit.clear");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: ACTOR,
      targetType: "auth_attempts",
      targetId: "email",
    });
    expect(rows[0].detailJson).toContain('"cleared":1');
    expect(rows[0].detailJson).not.toContain("Jane@Example.com");
    expect(rows[0].detailJson).not.toContain("jane@example.com");

    const invalid = core.clearRateLimitsCore({
      actorId: ACTOR,
      scope: "email",
      value: "not-an-email",
    });
    expect(invalid.ok).toBe(false);
    expect(auditRows("system.rate_limit.clear")).toHaveLength(1);

    const all = core.clearRateLimitsCore({ actorId: ACTOR, scope: "all" });
    expect(all).toEqual({ ok: true, cleared: 0 });
    expect(auditRows("system.rate_limit.clear")).toHaveLength(2);
  });

  it("audits email retries and queues the row", () => {
    const id = randomUUID();
    client.systemDb
      .insert(schema.emailOutbox)
      .values({
        id,
        toEmail: "jane@example.com",
        template: "welcome",
        variablesJson: JSON.stringify({ name: "Jane", appUrl: "https://example.com" }),
        status: "dead",
        attempts: 5,
        lastError: "nope",
        nextAttemptAt: new Date(),
        createdAt: new Date(),
      })
      .run();
    const result = core.retryEmailCore({ actorId: ACTOR, id });
    expect(result).toEqual({ ok: true });
    const rows = auditRows("system.email.retry");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: ACTOR,
      targetType: "email_outbox",
      targetId: id,
    });
    expect(rows[0].detailJson).toContain('"outcome":"queued"');
    expect(rows[0].detailJson).not.toContain("jane@example.com");
  });

  it("audits sign-up policy, invite, remove and reset actions", () => {
    expect(
      core.saveSignupPolicyCore({ actorId: ACTOR, mode: "allowlist", maxUsers: 5 }),
    ).toMatchObject({ ok: true });
    expect(core.inviteEmailCore({ actorId: ACTOR, email: "Friend@Example.com" })).toMatchObject({
      ok: true,
      changed: true,
    });
    expect(policy.getEffectiveSignupPolicy().allowedEmails).toEqual(["friend@example.com"]);
    expect(
      core.removeAllowlistEmailCore({ actorId: ACTOR, email: "friend@example.com" }),
    ).toMatchObject({ ok: true, changed: true });
    core.resetSignupPolicyCore({ actorId: ACTOR });
    expect(policy.readSignupPolicyOverride()).toBeNull();

    expect(auditRows("system.signup_policy.save")).toHaveLength(1);
    const invites = auditRows("system.signup_policy.invite");
    expect(invites).toHaveLength(1);
    expect(invites[0].detailJson).toContain('"added":true');
    expect(invites[0].detailJson).not.toContain("Friend@Example.com");
    expect(invites[0].detailJson).not.toContain("friend@example.com");
    expect(auditRows("system.signup_policy.remove")).toHaveLength(1);
    expect(auditRows("system.signup_policy.reset")).toHaveLength(1);
    expect(
      core.saveSignupPolicyCore({ actorId: ACTOR, mode: "allowlist", maxUsers: 0 }).ok,
    ).toBe(false);
  });

  it("runs global jobs only, records job_runs_system and audits the run", async () => {
    const now = new Date("2026-12-23T10:00:00Z");
    const result = await core.runGlobalJobCore({ actorId: ACTOR, name: "test-core-job", now });
    expect(result).toEqual({ ok: true, status: "success", message: "Job finished: success." });
    expect(auditRows("system.job.run")).toHaveLength(1);
    expect(auditRows("system.job.run")[0]).toMatchObject({
      actorId: ACTOR,
      targetType: "job",
      targetId: "test-core-job",
    });
    expect(auditRows("system.job.run")[0].detailJson).toContain('"status":"success"');
    const runs = client.systemDb.select().from(schema.jobRunsSystem).all();
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({
      jobName: "test-core-job",
      status: "success",
      messageRedacted: "ran fine",
    });

    expect(
      await core.runGlobalJobCore({ actorId: ACTOR, name: "test-core-peruser", now }),
    ).toEqual({ ok: false, error: "Only global jobs can be run here." });
    expect(await core.runGlobalJobCore({ actorId: ACTOR, name: "missing-job", now })).toEqual({
      ok: false,
      error: "Unknown job.",
    });
    expect(auditRows("system.job.run")).toHaveLength(1);
  });

  it("rate-limits manual job runs per admin", async () => {
    const now = new Date("2026-12-23T10:00:00Z");
    for (let index = 0; index < core.ADMIN_JOB_RUN_LIMIT; index += 1) {
      const result = await core.runGlobalJobCore({
        actorId: "owner-ratelimit",
        name: "test-core-job",
        now,
      });
      expect(result.ok).toBe(true);
    }
    const blocked = await core.runGlobalJobCore({
      actorId: "owner-ratelimit",
      name: "test-core-job",
      now,
    });
    expect(blocked).toEqual({
      ok: false,
      error: "Too many manual runs. Wait a minute.",
      rateLimited: true,
    });
    const audits = auditRows("system.job.run").filter((row) => row.actorId === "owner-ratelimit");
    expect(audits).toHaveLength(core.ADMIN_JOB_RUN_LIMIT);
  });
});
