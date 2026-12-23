import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-guard-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

const notFound = vi.hoisted(() =>
  vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
);

vi.mock("next/navigation", () => ({ notFound }));

type GuardModule = typeof import("./guard");
type UsersModule = typeof import("@/server/system/users");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type ContextModule = typeof import("@/server/db/context");

let guard: GuardModule;
let users: UsersModule;
let schema: SchemaModule;
let client: ClientModule;
let context: ContextModule;

function createUser(role: "owner" | "member", email: string, status: "active" | "disabled" = "active") {
  const id = crypto.randomUUID();
  const dbPath =
    role === "owner"
      ? path.resolve(process.env.DATABASE_PATH!)
      : path.join(process.env.USERS_DIR!, `${id}.db`);
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath,
      role,
      status,
      emailVerifiedAt: new Date(),
    })
    .run();
  return { id, email };
}

function withUserDb<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const userDb = context.openUserDb(userId);
  return Promise.resolve(context.runWithUserDb(userDb, fn));
}

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  guard = await import("./guard");
  users = await import("@/server/system/users");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  context = await import("@/server/db/context");
});

beforeEach(() => {
  notFound.mockClear();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("admin guard", () => {
  it("returns the active owner and allows admin routes", async () => {
    const owner = createUser("owner", "owner@example.com");

    const admin = await withUserDb(owner.id, () => guard.getAdminUser());
    expect(admin?.id).toBe(owner.id);
    expect(admin?.role).toBe("owner");

    const required = await withUserDb(owner.id, () => guard.requireSuperAdmin());
    expect(required.id).toBe(owner.id);

    const asserted = await withUserDb(owner.id, () => guard.assertSuperAdminAction());
    expect(asserted.id).toBe(owner.id);

    const blocked = await withUserDb(owner.id, () => guard.requireAdminRoute());
    expect(blocked).toBeNull();
  });

  it("returns null for a member and gives a 404 without revealing the route", async () => {
    const member = createUser("member", "member@example.com");

    expect(await withUserDb(member.id, () => guard.getAdminUser())).toBeNull();

    await expect(
      withUserDb(member.id, () => guard.requireSuperAdmin()),
    ).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(1);

    await expect(
      withUserDb(member.id, () => guard.assertSuperAdminAction()),
    ).rejects.toMatchObject({ name: "AdminNotFoundError", code: "not_found", message: "Not found." });

    const response = await withUserDb(member.id, () => guard.requireAdminRoute());
    expect(response?.status).toBe(404);
    expect(await response?.text()).toBe("Not found.");
  });

  it("treats a disabled owner as signed out", async () => {
    const owner = createUser("owner", "disabled-owner@example.com");
    const db = context.openUserDb(owner.id);
    client.systemDb
      .update(schema.users)
      .set({ status: "disabled" })
      .where(eq(schema.users.id, owner.id))
      .run();

    expect(await context.runWithUserDb(db, () => guard.getAdminUser())).toBeNull();
    await expect(
      context.runWithUserDb(db, () => guard.assertSuperAdminAction()),
    ).rejects.toMatchObject({ name: "AdminNotFoundError" });
  });

  it("treats signed-out callers as having no admin access", async () => {
    expect(await guard.getAdminUser()).toBeNull();
    await expect(guard.requireSuperAdmin()).rejects.toThrow("NEXT_NOT_FOUND");
    await expect(guard.assertSuperAdminAction()).rejects.toMatchObject({
      name: "AdminNotFoundError",
    });
    const response = await guard.requireAdminRoute();
    expect(response?.status).toBe(404);
  });
});
