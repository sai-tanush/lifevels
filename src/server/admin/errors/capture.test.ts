import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-errors-capture-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type CaptureModule = typeof import("./capture");
type RecordModule = typeof import("./record");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let capture: CaptureModule;
let record: RecordModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  capture = await import("./capture");
  record = await import("./record");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  record.resetErrorStormControl();
  client.systemDb.delete(schema.appErrorHits).run();
  client.systemDb.delete(schema.appErrors).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("captureServerError", () => {
  it("maps request error contexts to route/server_action sources with user attribution", () => {
    const route = capture.captureRequestError(
      new Error("route handler failed"),
      { path: "/api/things", headers: { "x-planvell-user": "user-1" } },
      { routeType: "route", routePath: "/api/things" },
    );
    expect(route?.recorded).toBe(true);

    const action = capture.captureRequestError(
      new Error("server action failed"),
      { path: "/tasks", headers: { "x-planvell-user": ["user-2"] } },
      { routeType: "action", routePath: "/tasks" },
    );
    expect(action?.recorded).toBe(true);

    const render = capture.captureRequestError(
      new Error("render failed"),
      { path: "/dashboard", headers: {} },
      { routeType: "render", routePath: "/dashboard" },
    );
    expect(render?.recorded).toBe(true);

    const rows = client.systemDb.select().from(schema.appErrors).all();
    const byMessage = new Map(rows.map((row) => [row.messageRedacted, row]));
    expect(byMessage.get("route handler failed")).toMatchObject({
      source: "route",
      affectedUsers: 1,
      stackRedacted: expect.stringContaining("Route: /api/things"),
    });
    expect(byMessage.get("server action failed")).toMatchObject({
      source: "server_action",
      affectedUsers: 1,
    });
    expect(byMessage.get("render failed")).toMatchObject({
      source: "route",
      affectedUsers: 0,
    });
  });

  it("ignores Next redirects and not-found control flow errors", () => {
    const redirect = Object.assign(new Error("NEXT_REDIRECT"), {
      digest: "NEXT_REDIRECT;replace;/dashboard;307;",
    });
    const notFound = Object.assign(new Error("NEXT_NOT_FOUND"), {
      digest: "NEXT_NOT_FOUND",
    });
    expect(capture.captureServerError(redirect)).toBeNull();
    expect(capture.captureServerError(notFound)).toBeNull();
    expect(client.systemDb.select().from(schema.appErrors).all()).toHaveLength(0);
  });

  it("never throws for hostile values", () => {
    const hostile = {
      get message(): string {
        throw new Error("boom");
      },
    };
    expect(() => capture.captureServerError(hostile)).not.toThrow();
  });
});
