import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-demo-actions-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "admin-demo-actions-secret-0123456789abcdef";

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
      }),
  ),
}));

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/server/email", () => ({ processEmailOutbox: vi.fn(async () => undefined) }));

type ActionsModule = typeof import("./actions");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");
type RecentAuthModule = typeof import("@/server/admin/recent-auth");
type ContextModule = typeof import("@/server/db/context");
type DemoModule = typeof import("@/server/admin/demo");

let actions: ActionsModule;
let client: ClientModule;
let schema: SchemaModule;
let recentAuth: RecentAuthModule;
let context: ContextModule;
let demo: DemoModule;

const OWNER = "owner-demo-actions";
const MEMBER = "member-demo-actions";

function createUser(id: string, role: "owner" | "member"): void {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email: `${id}@example.com`,
      name: role === "owner" ? "Owner" : "Member",
      image: null,
      dbPath: path.join(process.env.USERS_DIR!, `${id}.db`),
      role,
      status: "active",
      emailVerifiedAt: new Date(),
      lastLoginAt: new Date(),
      sessionVersion: 0,
    })
    .run();
}

async function asUser<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const userDb = context.openUserDb(id);
  return context.runWithUserDb(userDb, fn);
}

async function grantRecentAuth(userId: string): Promise<void> {
  const token = await recentAuth.signRecentAuthToken(userId);
  if (!token) throw new Error("failed to sign recent auth token");
  mockCookieStore.values.set(recentAuth.ADMIN_REAUTH_COOKIE, token);
}

function clearRecentAuth(): void {
  mockCookieStore.values.clear();
}

function emptyForm(): FormData {
  return new FormData();
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  actions = await import("./actions");
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
  recentAuth = await import("@/server/admin/recent-auth");
  context = await import("@/server/db/context");
  demo = await import("@/server/admin/demo");
});

beforeEach(() => {
  context.closeAllUserDbs();
  clearRecentAuth();
  for (const table of [
    schema.appErrorHits,
    schema.appErrors,
    schema.activityDaily,
    schema.activityEvents,
    schema.loginEvents,
    schema.userPresence,
    schema.agentRuns,
    schema.jobRunsSystem,
    schema.emailOutbox,
    schema.apiTokens,
    schema.authTokens,
    schema.userCredentials,
    schema.adminAudit,
    schema.users,
  ]) {
    client.systemDb.delete(table).run();
  }
  createUser(OWNER, "owner");
  createUser(MEMBER, "member");
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin demo data actions", () => {
  it("requires recent auth for both load and remove without writing", async () => {
    const load = await asUser(OWNER, () => actions.loadDemoDataAction(undefined, emptyForm()));
    expect(load).toMatchObject({ error: expect.any(String), needsReauth: true });
    expect(demo.getAdminDemoStatus().loaded).toBe(false);

    const remove = await asUser(OWNER, () => actions.removeDemoDataAction(undefined, emptyForm()));
    expect(remove).toMatchObject({ error: expect.any(String), needsReauth: true });
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(0);
  });

  it("refuses members even with a recent-auth cookie and writes nothing", async () => {
    await grantRecentAuth(MEMBER);
    const load = await asUser(MEMBER, () => actions.loadDemoDataAction(undefined, emptyForm()));
    const remove = await asUser(MEMBER, () => actions.removeDemoDataAction(undefined, emptyForm()));
    expect(load).toEqual({ error: "Not found." });
    expect(remove).toEqual({ error: "Not found." });
    expect(demo.getAdminDemoStatus().loaded).toBe(false);
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(0);
  });

  it("validates input with zod before writing", async () => {
    await grantRecentAuth(OWNER);
    const hostile = new FormData();
    hostile.set("confirm", "x".repeat(10_000));
    expect(await asUser(OWNER, () => actions.loadDemoDataAction(undefined, hostile))).toMatchObject(
      {
        error: expect.any(String),
      },
    );
    expect(
      await asUser(OWNER, () => actions.removeDemoDataAction(undefined, hostile)),
    ).toMatchObject({
      error: expect.any(String),
    });
    expect(demo.getAdminDemoStatus().loaded).toBe(false);
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(0);
  });

  it("lets the owner load and remove with audit rows", async () => {
    await grantRecentAuth(OWNER);
    const load = await asUser(OWNER, () => actions.loadDemoDataAction(undefined, emptyForm()));
    expect(load).toMatchObject({ ok: true, message: expect.stringContaining("12 sample members") });
    expect(demo.getAdminDemoStatus()).toMatchObject({
      loaded: true,
      counts: { users: 12 },
    });

    const remove = await asUser(OWNER, () => actions.removeDemoDataAction(undefined, emptyForm()));
    expect(remove).toMatchObject({ ok: true, message: expect.stringContaining("Removed 12 demo") });
    expect(demo.getAdminDemoStatus().loaded).toBe(false);

    const audits = client.systemDb.select().from(schema.adminAudit).all();
    expect(audits.map((row) => row.action)).toEqual(
      expect.arrayContaining(["admin.demo.seed", "admin.demo.remove"]),
    );
    for (const row of audits) {
      expect(row.actorId).toBe(OWNER);
      expect(row.ipTrunc).toBe("203.0.113.0/24");
      expect(row.detailJson).not.toContain("demo.planvell.invalid");
    }
  });
});
