import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-credentials-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type CredentialsModule = typeof import("./credentials");
type SchemaModule = typeof import("./schema");
type ClientModule = typeof import("./client");

let credentials: CredentialsModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("./migrate")).runSystemMigrations();
  credentials = await import("./credentials");
  schema = await import("./schema");
  client = await import("./client");
});

beforeEach(() => {
  client.systemDb.delete(schema.userCredentials).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("password hashing", () => {
  it("hashes with bcrypt cost 12 and never stores the plain password", async () => {
    const hash = await credentials.hashPassword("a-long-passphrase");
    expect(hash).toMatch(/^\$2[aby]\$12\$/);
    expect(hash).not.toContain("a-long-passphrase");
    await expect(credentials.verifyPasswordHash("a-long-passphrase", hash)).resolves.toBe(true);
    await expect(credentials.verifyPasswordHash("wrong-passphrase", hash)).resolves.toBe(false);
    await expect(credentials.verifyPasswordHash("a-long-passphrase", "not-a-hash")).resolves.toBe(
      false,
    );
  }, 20000);

  it("creates, replaces and deletes a stored credential", async () => {
    await credentials.setPasswordCredential("user-1", "first-long-password");
    const first = credentials.getPasswordCredential("user-1");
    expect(first).not.toBeNull();
    expect(first?.passwordHash).toMatch(/^\$2[aby]\$12\$/);
    expect(first?.passwordHash).not.toBe("first-long-password");
    expect(credentials.hasPasswordCredential("user-1")).toBe(true);

    await credentials.setPasswordCredential("user-1", "second-long-password");
    const rows = client.systemDb
      .select()
      .from(schema.userCredentials)
      .where(eq(schema.userCredentials.userId, "user-1"))
      .all();
    expect(rows).toHaveLength(1);
    await expect(
      credentials.verifyUserPassword("user-1", "second-long-password"),
    ).resolves.toBe(true);
    await expect(
      credentials.verifyUserPassword("user-1", "first-long-password"),
    ).resolves.toBe(false);

    expect(credentials.deletePasswordCredential("user-1")).toBe(true);
    expect(credentials.getPasswordCredential("user-1")).toBeNull();
    expect(credentials.deletePasswordCredential("user-1")).toBe(false);
  }, 30000);

  it("fails unknown users after a dummy bcrypt compare", async () => {
    const started = Date.now();
    await expect(
      credentials.verifyUserPassword("missing-user", "anything-long"),
    ).resolves.toBe(false);
    // A real cost-12 compare; guards against accidentally skipping the dummy check.
    expect(Date.now() - started).toBeGreaterThanOrEqual(50);
  }, 20000);
});
