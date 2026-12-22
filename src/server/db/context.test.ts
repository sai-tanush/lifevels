import fs from "node:fs";
import { eq } from "drizzle-orm";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-context-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

const headerState = vi.hoisted(() => ({
  mode: "outside" as "outside" | "request",
  userId: null as string | null,
  sv: null as string | null,
}));

vi.mock("next/headers", () => ({
  headers: async () => {
    if (headerState.mode === "outside") {
      throw new Error(
        "`headers` was called outside a request scope. Read more: https://nextjs.org/docs/messages/next-dynamic-api-wrong-context",
      );
    }
    const values = new Headers();
    if (headerState.userId) values.set("x-planvell-user", headerState.userId);
    if (headerState.sv !== null) values.set("x-planvell-sv", headerState.sv);
    return values;
  },
}));

type ContextModule = typeof import("./context");
type UsersModule = typeof import("../system/users");
type SchemaModule = typeof import("../system/schema");
type DbClientModule = typeof import("./client");
type SystemClientModule = typeof import("../system/client");

let context: ContextModule;
let usersMod: UsersModule;
let schema: SchemaModule;
let dbClient: DbClientModule;
let systemClient: SystemClientModule;

function resetSignupEnv() {
  process.env.SIGNUP_MODE = "open";
  delete process.env.OWNER_EMAIL;
  delete process.env.MAX_USERS;
  process.env.ALLOWED_EMAILS = "";
}

function insertMember(id: string, email: string) {
  systemClient.systemDb
    .insert(schema.users)
    .values({
      id,
      email,
      dbPath: path.join(process.env.USERS_DIR!, `${id}.db`),
      role: "member",
      status: "active",
    })
    .run();
}

beforeAll(async () => {
  resetSignupEnv();
  (await import("../system/migrate")).runSystemMigrations();
  context = await import("./context");
  usersMod = await import("../system/users");
  schema = await import("../system/schema");
  dbClient = await import("./client");
  systemClient = await import("../system/client");
});

beforeEach(() => {
  resetSignupEnv();
  headerState.mode = "outside";
  headerState.userId = null;
  headerState.sv = null;
  context.closeAllUserDbs();
  systemClient.systemDb.delete(schema.users).run();
});

afterAll(() => {
  context.closeAllUserDbs();
  try {
    dbClient.sqlite.close();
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

describe("database resolution", () => {
  it("falls back to DATABASE_PATH only outside a request scope", async () => {
    headerState.mode = "outside";
    const userDb = await context.getUserDb();
    expect(userDb.userId).toBeNull();
    expect(userDb.path).toBe(path.resolve(process.env.DATABASE_PATH!));
    expect(await context.getCurrentUserId()).toBeNull();
  });

  it("throws UnauthorizedError inside a request with no user header", async () => {
    headerState.mode = "request";
    headerState.userId = null;
    await expect(context.getUserDb()).rejects.toBeInstanceOf(context.UnauthorizedError);
  });

  it("throws UnauthorizedError for unknown and disabled users", async () => {
    headerState.mode = "request";
    headerState.userId = "missing-user";
    await expect(context.getUserDb()).rejects.toBeInstanceOf(context.UnauthorizedError);

    insertMember("member-1", "member@example.com");
    systemClient.systemDb.update(schema.users).set({ status: "disabled" }).run();
    headerState.userId = "member-1";
    await expect(context.getUserDb()).rejects.toBeInstanceOf(context.UnauthorizedError);
  });

  it("rejects a session whose version no longer matches the user", async () => {
    insertMember("member-a", "a@example.com");
    headerState.mode = "request";
    headerState.userId = "member-a";
    headerState.sv = "0";
    await expect(context.getUserDb()).resolves.toMatchObject({ userId: "member-a" });

    expect(usersMod.bumpSessionVersion("member-a")).toBe(1);
    headerState.sv = "0";
    await expect(context.getUserDb()).rejects.toBeInstanceOf(context.UnauthorizedError);
    // A missing sv header counts as version 0 too.
    headerState.sv = null;
    await expect(context.getUserDb()).rejects.toBeInstanceOf(context.UnauthorizedError);
    headerState.sv = "not-a-number";
    await expect(context.getUserDb()).rejects.toBeInstanceOf(context.UnauthorizedError);
    headerState.sv = "1";
    await expect(context.getUserDb()).resolves.toMatchObject({ userId: "member-a" });
  });

  it("opens the request user's database inside a request", async () => {
    insertMember("member-a", "a@example.com");
    headerState.mode = "request";
    headerState.userId = "member-a";

    const userDb = await context.getUserDb();
    expect(userDb.userId).toBe("member-a");
    expect(userDb.path).toBe(path.join(process.env.USERS_DIR!, "member-a.db"));
    expect(await context.getCurrentUserId()).toBe("member-a");
  });

  it("lets an explicit scope win over the request and the fallback", async () => {
    insertMember("member-a", "a@example.com");
    insertMember("member-b", "b@example.com");
    const scopeB = context.openUserDb("member-b");

    headerState.mode = "request";
    headerState.userId = "member-a";
    const insideRequest = await context.runWithUserDb(scopeB, () => context.getUserDb());
    expect(insideRequest.userId).toBe("member-b");
    expect(insideRequest.sqlite).toBe(scopeB.sqlite);

    headerState.mode = "outside";
    const outsideRequest = await context.runWithUserDb(scopeB, () => context.getUserDb());
    expect(outsideRequest.userId).toBe("member-b");
  });
});

describe("openUserDb", () => {
  it("creates, migrates and seeds a new user file exactly once", async () => {
    const created = usersMod.upsertUserOnSignIn({ email: "new@example.com" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const userId = created.user.id;
    const filePath = created.user.dbPath;
    expect(fs.existsSync(filePath)).toBe(false);

    const opened = context.openUserDb(userId);
    expect(fs.existsSync(filePath)).toBe(true);
    expect(opened.userId).toBe(userId);
    expect(opened.path).toBe(filePath);
    expect(opened.sqlite.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(opened.sqlite.pragma("foreign_keys", { simple: true })).toBe(1);

    const tables = opened.sqlite
      .prepare("select name from sqlite_master where type = 'table'")
      .all() as Array<{ name: string }>;
    expect(tables.map((t) => t.name)).toContain("areas");
    expect(tables.map((t) => t.name)).toContain("goals");

    const areaCount = () =>
      (opened.sqlite.prepare("select count(*) as count from areas").get() as { count: number })
        .count;
    expect(areaCount()).toBe(6);
    const seededFlag = opened.sqlite
      .prepare("select value from settings where key = 'system.seeded_at'")
      .get() as { value: string } | undefined;
    expect(seededFlag?.value).toBeTruthy();

    const again = context.openUserDb(userId);
    expect(again.sqlite).toBe(opened.sqlite);

    opened.sqlite.prepare("delete from areas where name = 'Health'").run();
    expect(areaCount()).toBe(5);
    context.closeAllUserDbs();
    const reopened = context.openUserDb(userId);
    expect(
      (reopened.sqlite.prepare("select count(*) as count from areas").get() as { count: number })
        .count,
    ).toBe(5);
  });

  it("keeps two user databases isolated", () => {
    const first = usersMod.upsertUserOnSignIn({ email: "first@example.com" });
    const second = usersMod.upsertUserOnSignIn({ email: "second@example.com" });
    expect(first.ok && second.ok).toBe(true);
    if (!first.ok || !second.ok) return;

    const firstDb = context.openUserDb(first.user.id);
    const secondDb = context.openUserDb(second.user.id);
    firstDb.sqlite
      .prepare("insert into wins (id, date, text) values (?, ?, ?)")
      .run("win-1", "2027-01-01", "Only in first");

    const countFor = (sqlite: typeof firstDb.sqlite) =>
      (sqlite.prepare("select count(*) as count from wins").get() as { count: number }).count;
    expect(countFor(firstDb.sqlite)).toBe(1);
    expect(countFor(secondDb.sqlite)).toBe(0);
  });

  it("evicts the least recently used handle and closes it", () => {
    context.closeAllUserDbs();
    const ids = Array.from({ length: 65 }, (_, index) => `lru-${index}`);
    for (const [index, id] of ids.entries()) {
      insertMember(id, `lru-${index}@example.com`);
    }

    const handles = new Map<string, ReturnType<typeof context.openUserDb>>();
    const first = context.openUserDb(ids[0]);
    handles.set(ids[0], first);
    for (let index = 1; index < 64; index += 1) {
      handles.set(ids[index], context.openUserDb(ids[index]));
    }
    // Touch the oldest handle so lru-1 becomes the least recently used.
    expect(context.openUserDb(ids[0])).toBe(first);

    const overflow = context.openUserDb(ids[64]);
    expect(overflow.userId).toBe(ids[64]);
    expect((handles.get(ids[1])!.sqlite as unknown as { open: boolean }).open).toBe(false);
    expect((first.sqlite as unknown as { open: boolean }).open).toBe(true);
    expect((overflow.sqlite as unknown as { open: boolean }).open).toBe(true);
  });
});

describe("closeUserDb", () => {
  it("closes the cached handle and rejects the deleted user afterwards", async () => {
    const created = usersMod.upsertUserOnSignIn({ email: "deleted@example.com" });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    const userId = created.user.id;

    headerState.mode = "request";
    headerState.userId = userId;
    const opened = await context.getUserDb();
    expect(opened.userId).toBe(userId);
    expect(fs.existsSync(opened.path)).toBe(true);

    context.closeUserDb(userId);
    expect((opened.sqlite as unknown as { open: boolean }).open).toBe(false);

    const result = usersMod.deleteUserAccount(userId);
    expect(result.ok).toBe(true);
    expect(fs.existsSync(opened.path)).toBe(false);
    await expect(context.getUserDb()).rejects.toBeInstanceOf(context.UnauthorizedError);
  });

  it("does nothing for a user without an open handle", () => {
    expect(() => context.closeUserDb("never-opened")).not.toThrow();
  });
});

describe("forEachUserDb", () => {
  it("runs for each active user in isolation and continues after a failure", async () => {
    insertMember("job-a", "a@example.com");
    insertMember("job-b", "b@example.com");
    insertMember("job-c", "c@example.com");
    systemClient.systemDb
      .update(schema.users)
      .set({ status: "disabled" })
      .where(eq(schema.users.id, "job-c"))
      .run();

    const seen: string[] = [];
    const result = await context.forEachUserDb(async (userDb) => {
      seen.push(userDb.userId!);
      if (userDb.userId === "job-b") throw new Error("boom");
    });

    expect(seen.sort()).toEqual(["job-a", "job-b"]);
    expect(result.ran).toBe(2);
    expect(result.failed).toBe(1);
    expect(result.errors).toEqual(["boom"]);
  });
});
