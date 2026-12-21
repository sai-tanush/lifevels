import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-google-tz-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "planner.db");
process.env.SYSTEM_DATABASE_PATH = path.join(tmpDir, "planner.system.db");
process.env.USERS_DIR = path.join(tmpDir, "planner-users");

type EventsModule = typeof import("./events");
type SyncModule = typeof import("./sync");
type LegacyClientModule = typeof import("@/server/db/client");
type SystemClientModule = typeof import("@/server/system/client");

let events: EventsModule;
let sync: SyncModule;
let legacyClient: LegacyClientModule;
let systemClient: SystemClientModule;

function setTimezone(timezone: string): void {
  legacyClient.sqlite
    .prepare("insert or replace into settings (key, value) values ('timezone', ?)")
    .run(timezone);
}

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  legacyClient = await import("@/server/db/client");
  systemClient = await import("@/server/system/client");
  events = await import("./events");
  sync = await import("./sync");

  const start = Date.parse("2026-12-21T00:30:00Z");
  legacyClient.sqlite
    .prepare(
      "insert into calendar_events_cache (id, external_id, start, end, title, source, all_day) values (?, ?, ?, ?, ?, ?, ?)",
    )
    .run("boundary-event", "primary:boundary", start, null, "Boundary event", "google", 0);
});

afterAll(() => {
  try {
    legacyClient.sqlite.close();
  } catch {
    // already closed
  }
  try {
    systemClient.systemSqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("Google Calendar timezone", () => {
  it("shows cached events on the date in the user's timezone", async () => {
    setTimezone("Asia/Kolkata");
    expect(await events.getEventsForDate("2026-12-20")).toHaveLength(0);
    expect(await events.getEventsForDate("2026-12-21")).toHaveLength(1);

    setTimezone("America/New_York");
    expect(await events.getEventsForDate("2026-12-20")).toHaveLength(1);
    expect(await events.getEventsForDate("2026-12-21")).toHaveLength(0);

    setTimezone("Invalid/Zone");
    expect(await events.getEventsForDate("2026-12-21")).toHaveLength(1);
  });

  it("builds the 30-day sync range from the user's timezone with a default fallback", () => {
    const instant = new Date("2026-12-21T04:00:00Z");

    const newYork = sync.calendarSyncRange("America/New_York", instant);
    expect(newYork.today).toBe("2026-12-20");
    expect(newYork.timeMin.toISOString()).toBe("2026-12-20T05:00:00.000Z");

    const kolkata = sync.calendarSyncRange("Asia/Kolkata", instant);
    expect(kolkata.today).toBe("2026-12-21");
    expect(kolkata.timeMin.toISOString()).toBe("2026-12-20T18:30:00.000Z");

    const fallback = sync.calendarSyncRange("Invalid/Zone", instant);
    expect(fallback.timeZone).toBe("Asia/Kolkata");
    expect(fallback.timeMin.toISOString()).toBe(kolkata.timeMin.toISOString());
  });
});
