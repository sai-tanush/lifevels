import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-auth-purge-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type TokensModule = typeof import("@/server/system/auth-tokens");
type AttemptsModule = typeof import("@/server/system/auth-attempts");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let tokens: TokensModule;
let attempts: AttemptsModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  tokens = await import("@/server/system/auth-tokens");
  attempts = await import("@/server/system/auth-attempts");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("auth-purge daily job", () => {
  it("is registered and deletes expired/used tokens and old attempts", async () => {
    const { getJob } = await import("./registry");
    const job = getJob("auth-purge");
    expect(job).toBeTruthy();
    expect(job?.perUser).toBe(false);

    const now = new Date();
    const active = tokens.issueAuthToken({
      userId: "u1",
      type: "verify_email",
      now,
    });
    tokens.issueAuthToken({
      userId: "u2",
      type: "verify_email",
      now: new Date(now.getTime() - 25 * 60 * 60 * 1000),
      ttlMs: 1000,
    });
    const used = tokens.issueAuthToken({ userId: "u1", type: "password_reset", now });
    tokens.consumeAuthToken(used.token, "password_reset", now);
    attempts.hitAuthAttempt("old-key", 5, 60_000, new Date(now.getTime() - 25 * 60 * 60 * 1000));
    attempts.hitAuthAttempt("new-key", 5, 60_000, now);

    const message = await job!.fn();
    expect(String(message)).toContain("purged 2 token(s), 1 attempt(s)");

    const remainingTokens = client.systemDb.select().from(schema.authTokens).all();
    expect(remainingTokens.map((row) => row.id)).toEqual([active.tokenId]);
    const remainingAttempts = client.systemDb.select().from(schema.authAttempts).all();
    expect(remainingAttempts.map((row) => row.key)).toEqual(["new-key"]);
  }, 30000);
});
