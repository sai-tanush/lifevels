import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-errors-actions-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type RecordModule = typeof import("./record");
type ActionsModule = typeof import("./actions");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");
type ContextModule = typeof import("@/server/db/context");

let record: RecordModule;
let actions: ActionsModule;
let schema: SchemaModule;
let client: ClientModule;
let context: ContextModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  record = await import("./record");
  actions = await import("./actions");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
  context = await import("@/server/db/context");
});

beforeEach(() => {
  record.resetErrorStormControl();
  client.systemDb.delete(schema.appErrorHits).run();
  client.systemDb.delete(schema.appErrors).run();
  client.systemDb.delete(schema.adminAudit).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  context.closeAllUserDbs();
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function createUser(id: string, email: string, role: "owner" | "member") {
  client.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath:
        role === "owner"
          ? path.join(tmpDir, "planner.db")
          : path.join(tmpDir, "planner-users", `${id}.db`),
      role,
      status: "active",
      emailVerifiedAt: new Date(),
    })
    .run();
  return id;
}

function asUser<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const db = context.openUserDb(userId);
  return context.runWithUserDb(db, fn);
}

function formFor(id: string, extra: Record<string, string> = {}): FormData {
  const form = new FormData();
  form.set("id", id);
  for (const [key, value] of Object.entries(extra)) form.set(key, value);
  return form;
}

describe("admin error actions", () => {
  it("guards resolve/ignore/reopen for non-owners without mutating or auditing", async () => {
    const member = createUser("member-1", "member@example.com", "member");
    const created = record.recordError({ source: "route", error: new Error("guarded") });

    for (const action of [
      () => actions.resolveErrorAction(formFor(created.errorId!)),
      () => actions.ignoreErrorAction(formFor(created.errorId!)),
      () => actions.reopenErrorAction(formFor(created.errorId!)),
    ]) {
      await expect(asUser(member, action)).rejects.toMatchObject({
        name: "AdminNotFoundError",
      });
    }

    const row = client.systemDb
      .select()
      .from(schema.appErrors)
      .where(eq(schema.appErrors.id, created.errorId!))
      .get();
    expect(row?.status).toBe("open");
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(0);
  });

  it("lets the owner resolve, ignore and reopen with an audit row each time", async () => {
    const owner = createUser("owner-1", "owner@example.com", "owner");
    const created = record.recordError({ source: "route", error: new Error("audited") });
    const id = created.errorId!;

    await asUser(owner, () => actions.resolveErrorAction(formFor(id)));
    let row = client.systemDb.select().from(schema.appErrors).where(eq(schema.appErrors.id, id)).get();
    expect(row?.status).toBe("resolved");
    expect(row?.resolvedAt).toBeInstanceOf(Date);

    await asUser(owner, () => actions.ignoreErrorAction(formFor(id)));
    row = client.systemDb.select().from(schema.appErrors).where(eq(schema.appErrors.id, id)).get();
    expect(row?.status).toBe("ignored");
    expect(row?.resolvedAt).toBeNull();

    await asUser(owner, () => actions.reopenErrorAction(formFor(id)));
    row = client.systemDb.select().from(schema.appErrors).where(eq(schema.appErrors.id, id)).get();
    expect(row?.status).toBe("open");
    expect(row?.resolvedAt).toBeNull();

    const audits = client.systemDb.select().from(schema.adminAudit).all();
    expect(audits).toHaveLength(3);
    expect(audits.map((audit) => audit.action).sort()).toEqual([
      "error.ignore",
      "error.reopen",
      "error.resolve",
    ]);
    expect(audits.every((audit) => audit.actorId === owner)).toBe(true);
    expect(audits.every((audit) => audit.targetType === "app_error" && audit.targetId === id)).toBe(
      true,
    );
  });

  it("clears the regressed marker when a regressed error is resolved again", async () => {
    const owner = createUser("owner-2", "owner2@example.com", "owner");
    const created = record.recordError({ source: "job", error: new Error("regress") });
    const id = created.errorId!;
    client.systemDb
      .update(schema.appErrors)
      .set({ status: "resolved", resolvedAt: new Date("2026-12-01T00:00:00Z") })
      .where(eq(schema.appErrors.id, id))
      .run();
    record.recordError({
      source: "job",
      error: new Error("regress"),
      now: new Date("2026-12-02T00:00:00Z"),
    });
    let row = client.systemDb.select().from(schema.appErrors).where(eq(schema.appErrors.id, id)).get();
    expect(record.isRegressed(row!)).toBe(true);

    await asUser(owner, () => actions.resolveErrorAction(formFor(id)));
    row = client.systemDb.select().from(schema.appErrors).where(eq(schema.appErrors.id, id)).get();
    expect(row?.status).toBe("resolved");
    expect(record.isRegressed(row!)).toBe(false);
  });

  it("returns an error for unknown ids and missing ids", async () => {
    const owner = createUser("owner-3", "owner3@example.com", "owner");
    await expect(
      asUser(owner, () => actions.resolveErrorAction(formFor("missing-id"))),
    ).resolves.toBeUndefined();
    await expect(
      asUser(owner, () => actions.resolveErrorAction(formFor(""))),
    ).resolves.toBeUndefined();
    expect(client.systemDb.select().from(schema.adminAudit).all()).toHaveLength(0);
  });
});
