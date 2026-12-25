import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-auth-attempts-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type AttemptsModule = typeof import("./auth-attempts");
type SchemaModule = typeof import("./schema");
type ClientModule = typeof import("./client");

let attempts: AttemptsModule;
let schema: SchemaModule;
let client: ClientModule;

const NOW = new Date("2026-12-22T10:00:00.000Z");
const WINDOW = 60_000;

beforeAll(async () => {
  (await import("./migrate")).runSystemMigrations();
  attempts = await import("./auth-attempts");
  schema = await import("./schema");
  client = await import("./client");
});

beforeEach(() => {
  client.systemDb.delete(schema.authAttempts).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("fixed-window auth attempts", () => {
  it("allows exactly the limit inside a window, then blocks with a retry time", () => {
    expect(attempts.hitAuthAttempt("k", 3, WINDOW, NOW)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterMs: 0,
    });
    expect(attempts.hitAuthAttempt("k", 3, WINDOW, NOW)).toMatchObject({
      allowed: true,
      remaining: 1,
    });
    expect(attempts.hitAuthAttempt("k", 3, WINDOW, NOW)).toMatchObject({
      allowed: true,
      remaining: 0,
    });
    const blockedAt = new Date(NOW.getTime() + 10_000);
    expect(attempts.hitAuthAttempt("k", 3, WINDOW, blockedAt)).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterMs: 50_000,
    });
  });

  it("starts a fresh count once the window has passed", () => {
    for (let i = 0; i < 3; i += 1) {
      attempts.hitAuthAttempt("k", 3, WINDOW, NOW);
    }
    expect(attempts.hitAuthAttempt("k", 3, WINDOW, NOW).allowed).toBe(false);
    const nextWindow = new Date(NOW.getTime() + WINDOW);
    expect(attempts.hitAuthAttempt("k", 3, WINDOW, nextWindow)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterMs: 0,
    });
  });

  it("keeps counters independent per key", () => {
    attempts.hitAuthAttempt("email:a", 1, WINDOW, NOW);
    expect(attempts.hitAuthAttempt("email:a", 1, WINDOW, NOW).allowed).toBe(false);
    expect(attempts.hitAuthAttempt("email:b", 1, WINDOW, NOW).allowed).toBe(true);
    expect(attempts.hitAuthAttempt("ip:1", 5, WINDOW, NOW).allowed).toBe(true);
  });

  it("reserves attempts atomically and returns them on release", () => {
    const reservations = Array.from({ length: 5 }, () =>
      attempts.reserveAuthAttempt("k", 3, WINDOW, NOW),
    );
    expect(reservations.map((reservation) => reservation.allowed)).toEqual([
      true,
      true,
      true,
      false,
      false,
    ]);
    expect(client.systemDb.select().from(schema.authAttempts).all()[0].count).toBe(3);

    reservations[0].release();
    reservations[0].release();
    expect(client.systemDb.select().from(schema.authAttempts).all()[0].count).toBe(2);
    const afterRelease = attempts.reserveAuthAttempt("k", 3, WINDOW, new Date(NOW.getTime() + 1_000));
    expect(afterRelease).toMatchObject({ allowed: true, remaining: 0 });
    expect(client.systemDb.select().from(schema.authAttempts).all()[0].count).toBe(3);

    const old = attempts.reserveAuthAttempt("k2", 1, WINDOW, NOW);
    const next = new Date(NOW.getTime() + WINDOW + 1);
    const newer = attempts.reserveAuthAttempt("k2", 1, WINDOW, next);
    expect(old.allowed).toBe(true);
    expect(newer.allowed).toBe(true);
    old.release();
    const row = client.systemDb
      .select()
      .from(schema.authAttempts)
      .all()
      .find((entry) => entry.key === "k2");
    expect(row?.count).toBe(1);
    expect(row?.windowStart.getTime()).toBe(next.getTime());
  });

  it("peeks at a key without consuming the attempt budget", () => {
    expect(attempts.peekAuthAttempt("k", 2, WINDOW, NOW)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterMs: 0,
    });
    expect(attempts.peekAuthAttempt("k", 2, WINDOW, NOW)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterMs: 0,
    });
    attempts.hitAuthAttempt("k", 2, WINDOW, NOW);
    expect(attempts.peekAuthAttempt("k", 2, WINDOW, NOW)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterMs: 0,
    });
    expect(client.systemDb.select().from(schema.authAttempts).all()[0].count).toBe(1);
    const blockedAt = new Date(NOW.getTime() + 15_000);
    expect(attempts.peekAuthAttempt("k", 2, WINDOW, blockedAt)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterMs: 0,
    });
    attempts.hitAuthAttempt("k", 2, WINDOW, blockedAt);
    expect(attempts.peekAuthAttempt("k", 2, WINDOW, blockedAt)).toEqual({
      allowed: false,
      remaining: 0,
      retryAfterMs: 45_000,
    });
    const nextWindow = new Date(NOW.getTime() + WINDOW);
    expect(attempts.peekAuthAttempt("k", 2, WINDOW, nextWindow)).toEqual({
      allowed: true,
      remaining: 2,
      retryAfterMs: 0,
    });
  });

  it("purges old counters but keeps recent ones", () => {
    attempts.hitAuthAttempt("old", 5, WINDOW, new Date("2026-12-20T00:00:00.000Z"));
    attempts.hitAuthAttempt("recent", 5, WINDOW, NOW);
    expect(attempts.purgeOldAuthAttempts(new Date(NOW.getTime() + 2 * 60 * 60 * 1000))).toBe(1);
    const rows = client.systemDb.select().from(schema.authAttempts).all();
    expect(rows.map((row) => row.key)).toEqual(["recent"]);
  });
});
