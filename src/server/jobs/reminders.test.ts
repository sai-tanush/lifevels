import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

let tmpDir: string;
let closeDb: (() => void) | null = null;
let dbMod: typeof import("@/server/db/client");
let remindersMod: typeof import("./reminders");

beforeAll(async () => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-reminders-test-"));
  process.env.DATABASE_PATH = path.join(tmpDir, "test.db");
  const migrateMod = await import("@/server/db/migrate");
  migrateMod.runMigrations();
  dbMod = await import("@/server/db/client");
  remindersMod = await import("./reminders");
  closeDb = () => {
    try {
      dbMod.sqlite.close();
    } catch {
      // already closed
    }
  };
});

afterAll(() => {
  closeDb?.();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("screen-time reminder", () => {
  it("defaults to 21:30 local time and off", async () => {
    const def = remindersMod.REMINDER_DEFS.find((item) => item.key === "screen-time");
    expect(def).toMatchObject({
      label: "Screen time",
      defaultTime: "21:30",
      defaultEnabled: false,
      title: "Screen time",
      body: "Log today's screen time.",
      url: "/hobbies?screenTime=1",
    });

    const view = await remindersMod.getReminderSettingsView();
    const row = view.find((item) => item.key === "screen-time");
    expect(row).toMatchObject({ enabled: false, time: "21:30", scheduled: true });
  });

  it("fires at 21:30 only once enabled, and not at other times", async () => {
    const kolkata2130 = new Date("2026-11-20T21:30:00+05:30");
    const firstRun = await remindersMod.runReminders(kolkata2130);
    expect(firstRun).not.toContain("screen-time");

    await remindersMod.saveReminderSetting("screen-time", true, "21:30");
    const secondRun = await remindersMod.runReminders(kolkata2130);
    expect(secondRun).toContain("screen-time: skipped");

    const kolkata2129 = new Date("2026-11-21T21:29:00+05:30");
    expect(await remindersMod.runReminders(kolkata2129)).toBe("No reminders due");

    const nextDay2130 = new Date("2026-11-21T21:30:00+05:30");
    expect(await remindersMod.runReminders(nextDay2130)).toContain("screen-time: skipped");
  });
});
