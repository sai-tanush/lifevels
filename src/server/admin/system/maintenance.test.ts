import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-admin-system-banner-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type MaintenanceModule = typeof import("./maintenance");
type CoreModule = typeof import("./actions-core");
type SchemaModule = typeof import("@/server/system/schema");
type ClientModule = typeof import("@/server/system/client");

let maintenance: MaintenanceModule;
let core: CoreModule;
let schema: SchemaModule;
let client: ClientModule;

beforeAll(async () => {
  (await import("@/server/system/migrate")).runSystemMigrations();
  maintenance = await import("./maintenance");
  core = await import("./actions-core");
  schema = await import("@/server/system/schema");
  client = await import("@/server/system/client");
});

beforeEach(() => {
  client.systemDb.delete(schema.systemSettings).run();
  client.systemDb.delete(schema.adminAudit).run();
});

afterAll(() => {
  client.systemSqlite.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("sanitizeBannerText", () => {
  it("strips HTML tags and script/style blocks, leaving plain text only", () => {
    expect(
      maintenance.sanitizeBannerText("<b>Maintenance</b> tonight <script>alert(1)</script>"),
    ).toBe("Maintenance tonight");
    expect(maintenance.sanitizeBannerText('<img src=x onerror="alert(1)">Hi there')).toBe(
      "Hi there",
    );
    expect(maintenance.sanitizeBannerText("<style>body{display:none}</style>Notice")).toBe(
      "Notice",
    );
    const text = maintenance.sanitizeBannerText("1 < 2 & 3 > 2");
    expect(text).not.toContain("<");
    expect(text).not.toContain(">");
  });

  it("collapses whitespace and control characters to one line", () => {
    expect(maintenance.sanitizeBannerText("  Line one\n\nLine\t two\u0000  ")).toBe(
      "Line one Line two",
    );
    expect(maintenance.sanitizeBannerText("\u0007\n\t")).toBe("");
  });

  it("caps at 200 characters and returns empty for non-text input", () => {
    expect(maintenance.sanitizeBannerText("a".repeat(250))).toHaveLength(
      maintenance.MAINTENANCE_BANNER_MAX_LENGTH,
    );
    expect(maintenance.sanitizeBannerText(null)).toBe("");
    expect(maintenance.sanitizeBannerText(undefined)).toBe("");
    expect(maintenance.sanitizeBannerText("<b></b>")).toBe("");
  });
});

describe("maintenance banner storage and audit", () => {
  it("reads null when unset and round-trips sanitized text", () => {
    expect(maintenance.getMaintenanceBanner()).toBeNull();
    core.setMaintenanceBannerCore({
      actorId: "owner-1",
      ip: "203.0.113.42",
      text: "<b>  Read-only tonight  </b><script>alert(1)</script>",
    });
    expect(maintenance.getMaintenanceBanner()).toBe("Read-only tonight");
    const stored = client.systemDb
      .select()
      .from(schema.systemSettings)
      .where(eq(schema.systemSettings.key, "maintenance_banner"))
      .get();
    expect(stored?.value).toBe("Read-only tonight");
    expect(stored?.value).not.toContain("<");
  });

  it("logs an audit row for set and clear without storing the banner text", () => {
    core.setMaintenanceBannerCore({
      actorId: "owner-1",
      text: "Scheduled maintenance at 22:00 IST",
      now: new Date("2026-12-23T10:00:00Z"),
    });
    core.setMaintenanceBannerCore({
      actorId: "owner-1",
      text: "",
      now: new Date("2026-12-23T11:00:00Z"),
    });
    expect(maintenance.getMaintenanceBanner()).toBeNull();
    const audits = client.systemDb.select().from(schema.adminAudit).all();
    expect(audits.map((row) => row.action).sort()).toEqual([
      "system.banner.clear",
      "system.banner.set",
    ]);
    const setRow = audits.find((row) => row.action === "system.banner.set");
    expect(setRow).toMatchObject({
      actorId: "owner-1",
      targetType: "system",
      targetId: "maintenance_banner",
    });
    expect(setRow?.detailJson).not.toContain("Scheduled maintenance");
  });
});
