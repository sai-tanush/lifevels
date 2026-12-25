import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-system-actions-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "admin-system-actions-secret-0123456789abcdef";

const mockCookieStore = vi.hoisted(() => {
  const values = new Map<string, string>();
  return {
    values,
    get: (name: string) =>
      values.has(name) ? { name, value: values.get(name) as string } : undefined,
    set: (cookie: { name: string; value: string }) => {
      values.set(cookie.name, cookie.value);
    },
    delete: (name: string) => {
      values.delete(name);
    },
  };
});

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => mockCookieStore),
  headers: vi.fn(
    async () =>
      new Headers({
        host: "localhost:3000",
        "x-forwarded-for": "203.0.113.9",
        "x-lifevels-user": "owner-system-actions",
      }),
  ),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/email", () => ({ processEmailOutbox: vi.fn(async () => undefined) }));

type ActionsModule = typeof import("./actions");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");
type RecentAuthModule = typeof import("@/server/admin/recent-auth");
type RegistryModule = typeof import("@/server/jobs/registry");
type MaintenanceModule = typeof import("@/server/admin/system/maintenance");

let actions: ActionsModule;
let client: ClientModule;
let schema: SchemaModule;
let recentAuth: RecentAuthModule;
let registry: RegistryModule;
let maintenance: MaintenanceModule;
let jobRuns = 0;

function formData(values: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  return data;
}

async function grantRecentAuth() {
  const token = await recentAuth.signRecentAuthToken("owner-system-actions");
  if (!token) throw new Error("failed to sign recent auth");
  mockCookieStore.values.set(recentAuth.ADMIN_REAUTH_COOKIE, token);
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  actions = await import("./actions");
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
  recentAuth = await import("@/server/admin/recent-auth");
  registry = await import("@/server/jobs/registry");
  maintenance = await import("@/server/admin/system/maintenance");
  registry.registerJob("test-admin-system-job", "* * * * *", async () => {
    jobRuns += 1;
    return "ok";
  });
});

beforeEach(() => {
  mockCookieStore.values.clear();
  jobRuns = 0;
  client.systemDb.delete(schema.users).run();
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.emailOutbox).run();
  client.systemDb.delete(schema.jobRunsSystem).run();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb
    .insert(schema.users)
    .values({
      id: "owner-system-actions",
      email: "owner-system-actions@example.com",
      name: null,
      image: null,
      dbPath: path.join(tmpDir, "planner.db"),
      role: "owner",
      status: "active",
      emailVerifiedAt: new Date(),
      lastLoginAt: new Date(),
      sessionVersion: 0,
    })
    .run();
  client.systemDb
    .insert(schema.emailOutbox)
    .values({
      id: "dead-email-1",
      toEmail: "person@example.com",
      template: "welcome",
      variablesJson: "{}",
      status: "dead",
      attempts: 5,
      lastError: "failed",
      nextAttemptAt: new Date(),
      createdAt: new Date(),
    })
    .run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("system action recent-auth gate", () => {
  it("requires recent auth for banner, email retry and run-job actions", async () => {
    const banner = await actions.updateBannerAction(undefined, formData({ text: "Maintenance" }));
    expect(banner).toMatchObject({ error: expect.any(String), needsReauth: true });
    expect(maintenance.getMaintenanceBanner()).toBeNull();

    const retry = await actions.retryEmailAction(undefined, formData({ id: "dead-email-1" }));
    expect(retry).toMatchObject({ error: expect.any(String), needsReauth: true });
    const outboxRow = client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .find((row) => row.id === "dead-email-1");
    expect(outboxRow?.status).toBe("dead");

    const run = await actions.runJobAction(undefined, formData({ name: "test-admin-system-job" }));
    expect(run).toMatchObject({ error: expect.any(String), needsReauth: true });
    expect(jobRuns).toBe(0);
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(0);
  });

  it("allows and audits those actions with recent auth", async () => {
    await grantRecentAuth();

    expect(
      await actions.updateBannerAction(undefined, formData({ text: "Maintenance" })),
    ).toMatchObject({
      ok: true,
      banner: "Maintenance",
    });
    expect(maintenance.getMaintenanceBanner()).toBe("Maintenance");

    expect(
      await actions.retryEmailAction(undefined, formData({ id: "dead-email-1" })),
    ).toMatchObject({
      ok: true,
    });
    const outboxRow = client.systemDb
      .select()
      .from(schema.emailOutbox)
      .all()
      .find((row) => row.id === "dead-email-1");
    expect(outboxRow?.status).toBe("pending");

    const run = await actions.runJobAction(undefined, formData({ name: "test-admin-system-job" }));
    expect(run).toMatchObject({ ok: true });
    expect(jobRuns).toBe(1);

    const auditActions = client.systemDb
      .select({ action: schema.adminAudit.action })
      .from(schema.adminAudit)
      .all()
      .map((row) => row.action);
    expect(auditActions).toEqual(
      expect.arrayContaining(["system.banner.set", "system.email.retry", "system.job.run"]),
    );
  });

  it("validates hostile form input without writing", async () => {
    await grantRecentAuth();
    const huge = "x".repeat(10_000);
    expect(await actions.updateBannerAction(undefined, formData({ text: huge }))).toMatchObject({
      error: expect.any(String),
    });
    expect(await actions.retryEmailAction(undefined, formData({ id: huge }))).toMatchObject({
      error: expect.any(String),
    });
    expect(await actions.runJobAction(undefined, formData({ name: huge }))).toMatchObject({
      error: expect.any(String),
    });
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(0);
  });
});
