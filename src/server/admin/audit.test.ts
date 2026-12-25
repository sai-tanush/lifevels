import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-admin-audit-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type AuditModule = typeof import("./audit");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let audit: AuditModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  audit = await import("./audit");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  client.systemDb.delete(schema.adminAudit).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("recordAdminAudit", () => {
  it("redacts emails, tokens, amounts, secrets and long digit runs", () => {
    const row = audit.recordAdminAudit({
      actorId: "owner-1",
      action: "user.update",
      targetType: "user",
      targetId: "user-1",
      detail: {
        email: "jane.doe@example.com",
        token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.signature",
        password: "hunter2-long-password",
        amount: "₹1,25,000",
        note: "card 4111111111111111",
        opaque: "abcdefghijklmnopqrstuvwxyz0123456789",
        safe: "kept",
      },
      ip: "203.0.113.77",
    });

    const raw = row.detailJson;
    expect(raw).not.toContain("jane.doe@example.com");
    expect(raw).toContain("j***@example.com");
    expect(raw).not.toContain("hunter2");
    expect(raw).not.toContain("1,25,000");
    expect(raw).not.toContain("4111111111111111");
    expect(raw).not.toContain("abcdefghijklmnopqrstuvwxyz0123456789");
    expect(raw).not.toContain("eyJhbGciOiJIUzI1NiJ9");
    const parsed = JSON.parse(raw) as Record<string, string>;
    expect(parsed.safe).toBe("kept");
    expect(parsed.token).toBe("[redacted]");
    expect(parsed.password).toBe("[redacted]");
    expect(row.ipTrunc).toBe("203.0.113.0/24");
  });

  it("caps the detail JSON at 2 KB and stores valid JSON", () => {
    const huge: Record<string, string> = {};
    for (let index = 0; index < 20; index += 1) {
      huge[`field${index}`] = `${index} `.repeat(300).trim();
    }
    const row = audit.recordAdminAudit({
      actorId: "owner-1",
      action: "big.action",
      targetType: "system",
      detail: huge,
    });
    expect(Buffer.byteLength(row.detailJson, "utf8")).toBeLessThanOrEqual(
      audit.ADMIN_AUDIT_DETAIL_MAX_BYTES,
    );
    const parsed = JSON.parse(row.detailJson) as { truncated?: boolean; preview?: string };
    expect(parsed.truncated).toBe(true);
    expect(typeof parsed.preview).toBe("string");
  });

  it("is append-only: the module exposes no update, delete or remove helpers", () => {
    const exported = Object.keys(audit);
    expect(exported.filter((name) => /update|delete|remove|edit|purge|clear/i.test(name))).toEqual([]);
    expect(exported.sort()).toEqual(
      [
        "ADMIN_AUDIT_DETAIL_MAX_BYTES",
        "ADMIN_AUDIT_PAGE_SIZE",
        "encodeAuditCursor",
        "queryAdminAudit",
        "recordAdminAudit",
        "redactAuditDetail",
      ].sort(),
    );
  });
});

describe("queryAdminAudit", () => {
  it("paginates 50 rows per page with a stable cursor", () => {
    const base = Date.parse("2026-12-01T00:00:00Z");
    for (let index = 0; index < 55; index += 1) {
      audit.recordAdminAudit({
        actorId: "owner-1",
        action: `action.${index}`,
        targetType: "user",
        targetId: `user-${index}`,
        now: new Date(base + index * 1000),
      });
    }
    const first = audit.queryAdminAudit();
    expect(first.rows).toHaveLength(50);
    expect(first.rows[0].action).toBe("action.54");
    expect(first.rows[49].action).toBe("action.5");
    expect(first.nextCursor).toBeTruthy();

    const second = audit.queryAdminAudit({ cursor: first.nextCursor });
    expect(second.rows).toHaveLength(5);
    expect(second.rows.map((row) => row.action)).toEqual([
      "action.4",
      "action.3",
      "action.2",
      "action.1",
      "action.0",
    ]);
    expect(second.nextCursor).toBeNull();
  });

  it("filters by action, target and IST date", () => {
    audit.recordAdminAudit({
      actorId: "owner-1",
      action: "user.disable",
      targetType: "user",
      targetId: "alpha",
      now: new Date("2025-12-31T18:29:59Z"),
    });
    audit.recordAdminAudit({
      actorId: "owner-1",
      action: "user.enable",
      targetType: "user",
      targetId: "beta",
      now: new Date("2025-12-31T18:30:00Z"),
    });
    audit.recordAdminAudit({
      actorId: "owner-1",
      action: "system.restart",
      targetType: "system",
      targetId: "core",
      now: new Date("2025-12-31T18:30:01Z"),
    });

    expect(audit.queryAdminAudit({ action: "disable" }).rows.map((row) => row.targetId)).toEqual([
      "alpha",
    ]);
    expect(audit.queryAdminAudit({ target: "alpha" }).rows).toHaveLength(1);
    expect(audit.queryAdminAudit({ target: "beta" }).rows).toHaveLength(1);
    expect(audit.queryAdminAudit({ target: "system" }).rows.map((row) => row.action)).toEqual([
      "system.restart",
    ]);
    expect(audit.queryAdminAudit({ date: "2026-01-01" }).rows.map((row) => row.action)).toEqual([
      "system.restart",
      "user.enable",
    ]);
    expect(audit.queryAdminAudit({ date: "2025-12-31" }).rows.map((row) => row.action)).toEqual([
      "user.disable",
    ]);
    expect(audit.queryAdminAudit({ date: "not-a-date" }).rows).toHaveLength(3);
    expect(audit.queryAdminAudit({ action: "%_" }).rows).toHaveLength(3);
  });
});
