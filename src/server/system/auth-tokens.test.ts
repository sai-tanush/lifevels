import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-auth-tokens-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type TokensModule = typeof import("./auth-tokens");
type SchemaModule = typeof import("./schema");
type ClientModule = typeof import("./client");

let tokens: TokensModule;
let schema: SchemaModule;
let client: ClientModule;

const NOW = new Date("2026-12-22T10:00:00.000Z");

beforeAll(async () => {
  (await import("./migrate")).runSystemMigrations();
  tokens = await import("./auth-tokens");
  schema = await import("./schema");
  client = await import("./client");
});

beforeEach(() => {
  client.systemDb.delete(schema.authTokens).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("auth tokens", () => {
  it("stores only the SHA-256 hash of a 32-byte base64url token with the right TTL", () => {
    const verify = tokens.issueAuthToken({ userId: "u1", type: "verify_email", now: NOW });
    expect(verify.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(verify.token, "base64url")).toHaveLength(32);
    expect(verify.expiresAt.getTime() - NOW.getTime()).toBe(24 * 60 * 60 * 1000);

    const reset = tokens.issueAuthToken({ userId: "u1", type: "password_reset", now: NOW });
    expect(reset.expiresAt.getTime() - NOW.getTime()).toBe(60 * 60 * 1000);

    const rows = client.systemDb.select().from(schema.authTokens).all();
    expect(rows).toHaveLength(2);
    const verifyRow = rows.find((row) => row.id === verify.tokenId);
    expect(verifyRow?.tokenHash).toBe(
      crypto.createHash("sha256").update(verify.token).digest("hex"),
    );
    expect(verifyRow?.tokenHash).not.toBe(verify.token);
    expect(JSON.stringify(rows)).not.toContain(verify.token);
    expect(rows[0].tokenHash).not.toBe(rows[1].tokenHash);
  });

  it("invalidates older unused tokens of the same type for the same user", () => {
    const first = tokens.issueAuthToken({ userId: "u1", type: "verify_email", now: NOW });
    const otherType = tokens.issueAuthToken({
      userId: "u1",
      type: "password_reset",
      now: NOW,
    });
    const second = tokens.issueAuthToken({ userId: "u1", type: "verify_email", now: NOW });

    expect(tokens.peekAuthToken(first.token, "verify_email", NOW)).toEqual({
      ok: false,
      reason: "used",
    });
    expect(tokens.consumeAuthToken(first.token, "verify_email", NOW)).toEqual({
      ok: false,
      reason: "used",
    });
    expect(tokens.consumeAuthToken(second.token, "verify_email", NOW)).toMatchObject({
      ok: true,
      userId: "u1",
    });
    expect(tokens.consumeAuthToken(otherType.token, "password_reset", NOW)).toMatchObject({
      ok: true,
      userId: "u1",
    });
  });

  it("is single use", () => {
    const issued = tokens.issueAuthToken({ userId: "u1", type: "password_reset", now: NOW });
    expect(tokens.peekAuthToken(issued.token, "password_reset", NOW)).toMatchObject({
      ok: true,
      userId: "u1",
    });
    expect(tokens.consumeAuthToken(issued.token, "password_reset", NOW)).toMatchObject({
      ok: true,
      userId: "u1",
    });
    expect(tokens.consumeAuthToken(issued.token, "password_reset", NOW)).toEqual({
      ok: false,
      reason: "used",
    });
  });

  it("rejects expired, unknown, tampered and wrong-type tokens", () => {
    const expired = tokens.issueAuthToken({
      userId: "u2",
      type: "verify_email",
      now: NOW,
      ttlMs: 1000,
    });
    expect(
      tokens.consumeAuthToken(expired.token, "verify_email", new Date(NOW.getTime() + 1001)),
    ).toEqual({ ok: false, reason: "expired" });

    expect(tokens.consumeAuthToken("not-a-real-token", "verify_email", NOW)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(tokens.consumeAuthToken("", "verify_email", NOW)).toEqual({
      ok: false,
      reason: "invalid",
    });

    const current = tokens.issueAuthToken({ userId: "u1", type: "verify_email", now: NOW });
    expect(tokens.consumeAuthToken(`${current.token}x`, "verify_email", NOW)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(tokens.consumeAuthToken(current.token, "password_reset", NOW)).toEqual({
      ok: false,
      reason: "invalid",
    });
    expect(tokens.consumeAuthToken(current.token, "verify_email", NOW)).toMatchObject({ ok: true });
  });

  it("invalidates all unused tokens for a user when requested", () => {
    const verify = tokens.issueAuthToken({ userId: "u1", type: "verify_email", now: NOW });
    const reset = tokens.issueAuthToken({ userId: "u1", type: "password_reset", now: NOW });
    const otherUser = tokens.issueAuthToken({ userId: "u2", type: "verify_email", now: NOW });

    expect(tokens.invalidateUserTokens("u1", undefined, NOW)).toBe(2);
    expect(tokens.consumeAuthToken(verify.token, "verify_email", NOW)).toEqual({
      ok: false,
      reason: "used",
    });
    expect(tokens.consumeAuthToken(reset.token, "password_reset", NOW)).toEqual({
      ok: false,
      reason: "used",
    });
    expect(tokens.consumeAuthToken(otherUser.token, "verify_email", NOW)).toMatchObject({
      ok: true,
    });
  });

  it("purges used and expired tokens but keeps active ones", () => {
    const active = tokens.issueAuthToken({ userId: "u1", type: "verify_email", now: NOW });
    const expired = tokens.issueAuthToken({
      userId: "u2",
      type: "verify_email",
      now: NOW,
      ttlMs: 1000,
    });
    const used = tokens.issueAuthToken({ userId: "u1", type: "password_reset", now: NOW });
    tokens.consumeAuthToken(used.token, "password_reset", NOW);

    const later = new Date(NOW.getTime() + 5000);
    expect(tokens.purgeAuthTokens(later)).toBe(2);
    const remaining = client.systemDb.select().from(schema.authTokens).all();
    expect(remaining.map((row) => row.id)).toEqual([active.tokenId]);
    expect(remaining.some((row) => row.id === expired.tokenId)).toBe(false);
  });
});
