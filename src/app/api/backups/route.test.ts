import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-backups-route-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

const state = vi.hoisted(() => ({
  admin: null as { id: string; email: string; role: "owner" } | null,
  user: null as { id: string; email: string; role: "owner" | "member" } | null,
  userThrows: false,
}));

const backupMocks = vi.hoisted(() => ({
  listBackups: vi.fn(async () => [
    {
      filename: "planner-2026-12-24.db",
      size: 128,
      modifiedAt: "2026-12-24T00:00:00.000Z",
      date: "2026-12-24",
      folder: "2026-12-24",
      systemSize: 64,
      usersSize: 64,
      totalSize: 128,
      userCount: 1,
    },
  ]),
  runBackup: vi.fn(async () => ({
    filename: "planner-2026-12-24.db",
    path: path.join(tmpDir, "backups", "2026-12-24", "system.db"),
    size: 128,
    pruned: [],
    date: "2026-12-24",
    folder: "2026-12-24",
    systemPath: path.join(tmpDir, "backups", "2026-12-24", "system.db"),
    systemSize: 64,
    users: [],
    usersSize: 64,
    totalSize: 128,
  })),
}));

vi.mock("@/server/admin/guard", () => ({
  getAdminUser: vi.fn(async () => state.admin),
}));

vi.mock("@/server/system/current-user", () => ({
  getCurrentUser: vi.fn(async () => {
    if (state.userThrows) throw new Error("Missing signed-in user.");
    return state.user;
  }),
}));

vi.mock("@/server/jobs/backups", () => backupMocks);

type RouteModule = typeof import("./route");
type ClientModule = typeof import("@/server/system/client");
type SchemaModule = typeof import("@/server/system/schema");

let route: RouteModule;
let client: ClientModule;
let schema: SchemaModule;

const OWNER = { id: "owner-1", email: "owner@example.com", role: "owner" as const };
const MEMBER = { id: "member-1", email: "member@example.com", role: "member" as const };

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  route = await import("./route");
  client = await import("@/server/system/client");
  schema = await import("@/server/system/schema");
});

beforeEach(() => {
  state.admin = null;
  state.user = null;
  state.userThrows = false;
  backupMocks.listBackups.mockClear();
  backupMocks.runBackup.mockClear();
  client.systemDb.delete(schema.authAttempts).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("/api/backups access control", () => {
  it("lets the owner list backups", async () => {
    state.admin = OWNER;
    const response = await route.GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      backups: [expect.objectContaining({ filename: "planner-2026-12-24.db" })],
    });
  });

  it("returns a plain 404 for a signed-in member on GET and POST", async () => {
    state.user = MEMBER;
    for (const response of [await route.GET(), await route.POST()]) {
      expect(response.status).toBe(404);
      expect(response.headers.get("content-type")).toContain("text/plain");
      expect(response.headers.get("cache-control")).toContain("no-store");
      expect(await response.text()).toBe("Not found.");
    }
    expect(backupMocks.listBackups).not.toHaveBeenCalled();
    expect(backupMocks.runBackup).not.toHaveBeenCalled();
  });

  it("returns 401 JSON when signed out", async () => {
    for (const userThrows of [false, true]) {
      state.userThrows = userThrows;
      for (const response of [await route.GET(), await route.POST()]) {
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({ ok: false, error: "Not signed in." });
      }
    }
    expect(backupMocks.listBackups).not.toHaveBeenCalled();
    expect(backupMocks.runBackup).not.toHaveBeenCalled();
  });
});

describe("/api/backups POST throttle", () => {
  it("allows one owner backup per 60 seconds and returns 429 on the next", async () => {
    state.admin = OWNER;
    const first = await route.POST();
    expect(first.status).toBe(200);
    expect(await first.json()).toMatchObject({ ok: true, filename: "planner-2026-12-24.db" });

    const second = await route.POST();
    expect(second.status).toBe(429);
    expect(await second.json()).toMatchObject({
      ok: false,
      error: expect.stringContaining("60 seconds"),
    });
    expect(second.headers.get("retry-after")).toMatch(/^\d+$/);
    expect(backupMocks.runBackup).toHaveBeenCalledTimes(1);
  });

  it("does not throttle retries after a failed backup", async () => {
    state.admin = OWNER;
    backupMocks.runBackup.mockRejectedValueOnce(new Error("disk full"));
    const failed = await route.POST();
    expect(failed.status).toBe(500);
    expect(await failed.json()).toEqual({ ok: false, error: "disk full" });

    const retry = await route.POST();
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ ok: true });
    expect(backupMocks.runBackup).toHaveBeenCalledTimes(2);
  });
});
