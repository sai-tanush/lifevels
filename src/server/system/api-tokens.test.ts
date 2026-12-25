import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-api-tokens-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type TokensModule = typeof import("./api-tokens");
type SystemClientModule = typeof import("./client");
type SystemSchemaModule = typeof import("./schema");
type SystemMigrateModule = typeof import("./migrate");

let tokens: TokensModule;
let systemClient: SystemClientModule;
let systemSchema: SystemSchemaModule;
let migrate: SystemMigrateModule;

beforeAll(async () => {
  migrate = await import("./migrate");
  migrate.runSystemMigrations();
  systemClient = await import("./client");
  systemSchema = await import("./schema");
  tokens = await import("./api-tokens");
});

beforeEach(() => {
  systemClient.systemDb.delete(systemSchema.apiTokens).run();
  systemClient.systemDb.delete(systemSchema.users).run();
  systemClient.systemDb
    .insert(systemSchema.users)
    .values([
      {
        id: "token-user-a",
        email: "token-a@example.com",
        dbPath: path.join(process.env.USERS_DIR!, "token-user-a.db"),
        role: "member",
        status: "active",
      },
      {
        id: "token-user-b",
        email: "token-b@example.com",
        dbPath: path.join(process.env.USERS_DIR!, "token-user-b.db"),
        role: "member",
        status: "active",
      },
    ])
    .run();
});

afterAll(() => {
  try {
    systemClient.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("api tokens", () => {
  it("generates pvl_ tokens, stores only the hash and prefix, and returns the raw token once", () => {
    const created = tokens.createApiToken({
      userId: "token-user-a",
      name: "Claude desktop",
      scopes: ["tasks:read", "tasks:write"],
      autoApply: false,
      expiresInDays: 30,
      now: new Date("2027-01-01T00:00:00Z"),
    });
    expect(created.token.startsWith("pvl_")).toBe(true);
    expect(created.token.length).toBeGreaterThan(40);
    expect(created.row.prefix).toBe(created.token.slice(0, 8));
    expect(created.row.tokenHash).toBe(tokens.hashApiToken(created.token));
    expect(created.row.tokenHash).not.toContain(created.token);
    expect(created.row.scopesJson).toEqual(["tasks:read", "tasks:write"]);
    expect(created.row.autoApply).toBe(false);
    expect(created.row.expiresAt?.toISOString()).toBe("2027-01-31T00:00:00.000Z");

    const listed = tokens.listApiTokens("token-user-a");
    expect(listed).toHaveLength(1);
    expect(listed[0]).not.toHaveProperty("token");
    expect(JSON.stringify(listed)).not.toContain(created.token);
  });

  it("looks up a token by hash with timingSafeEqual and updates lastUsedAt", () => {
    const created = tokens.createApiToken({
      userId: "token-user-a",
      name: "Agent",
      scopes: ["tasks:read"],
      now: new Date("2027-02-01T00:00:00Z"),
    });
    const auth = tokens.authenticateApiToken(created.token, new Date("2027-02-01T01:00:00Z"));
    expect(auth?.user.id).toBe("token-user-a");
    expect(auth?.scopes).toEqual(["tasks:read"]);
    expect(auth?.token.lastUsedAt?.toISOString()).toBe("2027-02-01T01:00:00.000Z");
    expect(tokens.authenticateApiToken(`${created.token}x`)).toBeNull();
    expect(tokens.authenticateApiToken("")).toBeNull();
    expect(tokens.authenticateApiToken("not-a-token")).toBeNull();
  });

  it("rejects revoked, expired and disabled-user tokens identically", () => {
    const now = new Date("2027-03-01T00:00:00Z");
    const revoked = tokens.createApiToken({
      userId: "token-user-a",
      name: "Revoked",
      scopes: ["tasks:read"],
      now,
    });
    expect(tokens.revokeApiToken("token-user-a", revoked.row.id, now)).toBe(true);
    expect(tokens.authenticateApiToken(revoked.token, now)).toBeNull();
    expect(tokens.authenticateApiToken(revoked.token, now)).toBeNull();
    expect(tokens.revokeApiToken("token-user-b", revoked.row.id, now)).toBe(false);

    const expiring = tokens.createApiToken({
      userId: "token-user-a",
      name: "Expiring",
      scopes: ["tasks:read"],
      expiresInDays: 30,
      now,
    });
    expect(tokens.authenticateApiToken(expiring.token, new Date(now.getTime() + 29 * 86400000))).not.toBeNull();
    expect(tokens.authenticateApiToken(expiring.token, new Date(now.getTime() + 31 * 86400000))).toBeNull();

    const active = tokens.createApiToken({
      userId: "token-user-a",
      name: "Active",
      scopes: ["tasks:read"],
      now,
    });
    systemClient.systemDb
      .update(systemSchema.users)
      .set({ status: "disabled" })
      .where(eq(systemSchema.users.id, "token-user-a"))
      .run();
    expect(tokens.authenticateApiToken(active.token, now)).toBeNull();
  });

  it("allows at most 10 active tokens per user; revoked and expired tokens free a slot", () => {
    const now = new Date("2027-04-01T00:00:00Z");
    const created = [];
    for (let i = 0; i < 10; i += 1) {
      created.push(
        tokens.createApiToken({
          userId: "token-user-a",
          name: `Token ${i}`,
          scopes: ["tasks:read"],
          now,
        }),
      );
    }
    expect(() =>
      tokens.createApiToken({
        userId: "token-user-a",
        name: "Too many",
        scopes: ["tasks:read"],
        now,
      }),
    ).toThrow(/10 active/);
    // Another user is unaffected.
    expect(
      tokens.createApiToken({
        userId: "token-user-b",
        name: "Other user",
        scopes: ["tasks:read"],
        now,
      }).token,
    ).toMatch(/^pvl_/);
    tokens.revokeApiToken("token-user-a", created[0].row.id, now);
    expect(
      tokens.createApiToken({
        userId: "token-user-a",
        name: "Replacement",
        scopes: ["tasks:read"],
        now,
      }).token,
    ).toMatch(/^pvl_/);
  });

  it("validates name, scopes and expiry", () => {
    expect(() =>
      tokens.createApiToken({ userId: "token-user-a", name: "  ", scopes: ["tasks:read"] }),
    ).toThrow(/name/i);
    expect(() =>
      tokens.createApiToken({ userId: "token-user-a", name: "Bad", scopes: [] }),
    ).toThrow(/scope/i);
    expect(() =>
      tokens.createApiToken({ userId: "token-user-a", name: "Bad", scopes: ["tasks:delete"] }),
    ).toThrow(/scope/i);
    expect(() =>
      tokens.createApiToken({
        userId: "token-user-a",
        name: "Bad",
        scopes: ["tasks:read"],
        expiresInDays: 12,
      }),
    ).toThrow(/30, 90 or 365/);
  });
});
