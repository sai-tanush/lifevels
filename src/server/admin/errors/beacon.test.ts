import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createSessionToken, SESSION_COOKIE } from "@/lib/auth/session";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-errors-beacon-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");
process.env.SESSION_SECRET = "beacon-test-session-secret-0123456789abcdef";

type BeaconModule = typeof import("./beacon");
type RecordModule = typeof import("./record");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let beacon: BeaconModule;
let record: RecordModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  beacon = await import("./beacon");
  record = await import("./record");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetErrorStormControl();
  client.systemDb.delete(schema.appErrorHits).run();
  client.systemDb.delete(schema.appErrors).run();
  client.systemDb.delete(schema.authAttempts).run();
  client.systemDb.delete(schema.users).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function beaconRequest(
  body: string,
  headers: Record<string, string> = {},
): Request {
  return new Request("http://127.0.0.1:4813/api/errors", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "user-agent": "Mozilla/5.0 (Macintosh) Chrome/131.0 Safari/537.36",
      "x-forwarded-for": "203.0.113.9",
      ...headers,
    },
    body,
  });
}

function storedErrors() {
  return client.systemDb.select().from(schema.appErrors).all();
}

describe("POST /api/errors beacon handler", () => {
  it("accepts a report without cookies and redacts it", async () => {
    const response = await beacon.handleErrorBeacon(
      beaconRequest(
        JSON.stringify({
          name: "TypeError",
          message: "Failed for jane@example.com paying ₹1,200 with token=abc123456",
          stack: "TypeError: x\n    at Chart (/app/chart.tsx:10:2)",
          route: "/analytics?token=secret",
        }),
      ),
    );
    expect(response.status).toBe(202);
    expect(await response.json()).toEqual({ ok: true });
    const rows = storedErrors();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ source: "client", name: "TypeError", count: 1 });
    expect(rows[0].messageRedacted).not.toContain("jane@example.com");
    expect(rows[0].messageRedacted).not.toContain("1,200");
    expect(rows[0].messageRedacted).not.toContain("abc123456");
    expect(rows[0].stackRedacted).toContain("Route: /analytics");
    expect(rows[0].stackRedacted).not.toContain("token=secret");
  });

  it("attributes a valid session cookie to the user but still works without one", async () => {
    const userId = "user-beacon-1";
    client.systemDb
      .insert(schema.users)
      .values({
        id: userId,
        email: "jane@example.com",
        dbPath: path.join(tmpDir, "planner-users", `${userId}.db`),
        role: "member",
        status: "active",
        emailVerifiedAt: new Date(),
      })
      .run();
    const token = await createSessionToken({
      userId,
      email: "jane@example.com",
      sessionVersion: 0,
    });
    const payload = JSON.stringify({ name: "Error", message: "Client failure" });

    const anonymous = await beacon.handleErrorBeacon(
      beaconRequest(payload, { "x-forwarded-for": "203.0.113.10" }),
    );
    expect(anonymous.status).toBe(202);

    const attributed = await beacon.handleErrorBeacon(
      beaconRequest(payload, {
        "x-forwarded-for": "203.0.113.11",
        cookie: `${SESSION_COOKIE}=${encodeURIComponent(token)}`,
      }),
    );
    expect(attributed.status).toBe(202);

    const rows = storedErrors();
    expect(rows).toHaveLength(1);
    expect(rows[0].count).toBe(2);
    expect(rows[0].affectedUsers).toBe(1);
    const hits = client.systemDb.select().from(schema.appErrorHits).all();
    expect(hits.map((hit) => hit.userId).sort()).toEqual([null, userId].sort());
  });

  it("rejects bad JSON, invalid payloads and oversize bodies", async () => {
    expect((await beacon.handleErrorBeacon(beaconRequest("{not json"))).status).toBe(400);
    expect(
      (await beacon.handleErrorBeacon(beaconRequest(JSON.stringify({ name: "Error" })))).status,
    ).toBe(400);
    expect(
      (
        await beacon.handleErrorBeacon(
          beaconRequest(JSON.stringify({ message: "x".repeat(5000) })),
        )
      ).status,
    ).toBe(413);
    expect(
      (
        await beacon.handleErrorBeacon(
          beaconRequest(JSON.stringify({ message: "small" }), {
            "content-length": "5000",
          }),
        )
      ).status,
    ).toBe(413);
    expect(storedErrors()).toHaveLength(0);
  });

  it("ignores bot user agents without storing anything", async () => {
    const response = await beacon.handleErrorBeacon(
      beaconRequest(JSON.stringify({ message: "bot noise" }), {
        "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      }),
    );
    expect(response.status).toBe(204);
    expect(storedErrors()).toHaveLength(0);
    expect(client.systemDb.select().from(schema.authAttempts).all()).toHaveLength(0);
  });

  it("rate limits per IP and per signed-in user", async () => {
    const payload = JSON.stringify({ message: "rate test" });
    for (let index = 0; index < beacon.ERROR_BEACON_RATE_LIMITS.ip.limit; index += 1) {
      const response = await beacon.handleErrorBeacon(
        beaconRequest(payload, { "x-forwarded-for": "198.51.100.7" }),
      );
      expect(response.status).toBe(202);
    }
    const blocked = await beacon.handleErrorBeacon(
      beaconRequest(payload, { "x-forwarded-for": "198.51.100.7" }),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);

    // Another IP still works, proving the limit is per IP.
    const otherIp = await beacon.handleErrorBeacon(
      beaconRequest(payload, { "x-forwarded-for": "198.51.100.8" }),
    );
    expect(otherIp.status).toBe(202);
  });

  it("limits a signed-in user across different IPs", async () => {
    const userId = "user-rate-1";
    client.systemDb
      .insert(schema.users)
      .values({
        id: userId,
        email: "rate@example.com",
        dbPath: path.join(tmpDir, "planner-users", `${userId}.db`),
        role: "member",
        status: "active",
        emailVerifiedAt: new Date(),
      })
      .run();
    const token = await createSessionToken({ userId, email: "rate@example.com", sessionVersion: 0 });
    const cookie = `${SESSION_COOKIE}=${encodeURIComponent(token)}`;
    const payload = JSON.stringify({ message: "user rate test" });
    for (let index = 0; index < beacon.ERROR_BEACON_RATE_LIMITS.user.limit; index += 1) {
      const response = await beacon.handleErrorBeacon(
        beaconRequest(payload, {
          "x-forwarded-for": `203.0.113.${index + 20}`,
          cookie,
        }),
      );
      expect(response.status).toBe(202);
    }
    const blocked = await beacon.handleErrorBeacon(
      beaconRequest(payload, { "x-forwarded-for": "203.0.113.250", cookie }),
    );
    expect(blocked.status).toBe(429);
  });
});
