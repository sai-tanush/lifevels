import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "planvell-comeback-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

type RemindersModule = typeof import("./reminders");
type ClientModule = typeof import("@/server/db/client");

let reminders: RemindersModule;
let client: ClientModule;

const baseEligibility = {
  today: "2026-12-22",
  timeZone: "Asia/Kolkata",
  onboardingStatus: "pending",
  hasPushSubscription: true,
  loggedToday: false,
  reminderEnabled: true,
  time: "19:00",
  currentTime: "19:00",
  lastSentDate: null,
};

beforeAll(async () => {
  const migrate = await import("@/server/db/migrate");
  migrate.runMigrations();
  client = await import("@/server/db/client");
  reminders = await import("./reminders");
});

afterAll(() => {
  try {
    client.sqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe("comeback reminder day math", () => {
  it("finds day 2, 3 and 7 after account creation in the user's timezone", () => {
    const created = new Date("2026-12-20T10:00:00Z"); // 15:30 IST on Dec 20
    expect(reminders.accountAgeDays(created, "2026-12-20", "Asia/Kolkata")).toBe(0);
    expect(reminders.accountAgeDays(created, "2026-12-22", "Asia/Kolkata")).toBe(2);
    expect(reminders.accountAgeDays(created, "2026-12-23", "Asia/Kolkata")).toBe(3);
    expect(reminders.accountAgeDays(created, "2026-12-27", "Asia/Kolkata")).toBe(7);
    expect(reminders.comebackDayForAge(2)).toBe(2);
    expect(reminders.comebackDayForAge(3)).toBe(3);
    expect(reminders.comebackDayForAge(7)).toBe(7);
    expect(reminders.comebackDayForAge(4)).toBeNull();
    expect(reminders.comebackDayForAge(8)).toBeNull();
  });

  it("resolves the earliest known account date", () => {
    const settingsDate = new Date("2026-12-01T00:00:00Z");
    const userDate = new Date("2026-12-05T00:00:00Z");
    expect(reminders.resolveAccountCreatedAt(settingsDate, userDate)).toEqual(settingsDate);
    expect(reminders.resolveAccountCreatedAt(null, userDate)).toEqual(userDate);
    expect(reminders.resolveAccountCreatedAt(settingsDate, null)).toEqual(settingsDate);
    expect(reminders.resolveAccountCreatedAt(null, null)).toBeNull();
  });

  it("varies the copy by day", () => {
    expect(reminders.COMEBACK_MESSAGES[2].body).toContain("Day 2: log one thing today");
    expect(reminders.COMEBACK_MESSAGES[3].body).toContain("Day 3");
    expect(reminders.COMEBACK_MESSAGES[7].body).toContain("Day 7");
    const def = reminders.REMINDER_DEFS.find((item) => item.key === "comeback");
    expect(def).toMatchObject({ defaultTime: "19:00", defaultEnabled: true });
  });
});

describe("comeback eligibility", () => {
  const created = new Date("2026-12-20T10:00:00Z");

  it("is eligible on day 2 at 19:00 when nothing was logged", () => {
    expect(
      reminders.evaluateComeback({ ...baseEligibility, accountCreatedAt: created }),
    ).toMatchObject({ eligible: true, day: 2 });
  });

  it("is off at other times, when disabled, already sent, logged, or without push", () => {
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: created,
        currentTime: "18:00",
      }),
    ).toMatchObject({ eligible: false, reason: "time" });
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: created,
        reminderEnabled: false,
      }),
    ).toMatchObject({ eligible: false, reason: "disabled" });
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: created,
        lastSentDate: "2026-12-22",
      }),
    ).toMatchObject({ eligible: false, reason: "sent" });
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: created,
        loggedToday: true,
      }),
    ).toMatchObject({ eligible: false, reason: "logged" });
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: created,
        hasPushSubscription: false,
      }),
    ).toMatchObject({ eligible: false, reason: "no_push" });
  });

  it("is off on other days, for old accounts, and for legacy accounts with unset status", () => {
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: created,
        today: "2026-12-21",
      }),
    ).toMatchObject({ eligible: false, reason: "day" });
    const old = new Date("2026-11-01T10:00:00Z");
    expect(
      reminders.evaluateComeback({ ...baseEligibility, accountCreatedAt: old }),
    ).toMatchObject({ eligible: false, reason: "old" });
    // Legacy planners (status unset and account older than 14 days) are off.
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: old,
        onboardingStatus: null,
      }),
    ).toMatchObject({ eligible: false, reason: "old" });
    // A brand-new account whose status is still unset can still get the nudge.
    expect(
      reminders.evaluateComeback({
        ...baseEligibility,
        accountCreatedAt: created,
        onboardingStatus: null,
      }).eligible,
    ).toBe(true);
  });
});

describe("comeback job run", () => {
  it("sends once at 19:00 for an eligible new account with a push subscription", async () => {
    const created = new Date("2026-12-20T10:00:00Z");
    client.sqlite
      .prepare(
        "insert into settings (key, value, updated_at) values (?, ?, ?), (?, ?, ?)",
      )
      .run(
        "onboarding.status",
        "pending",
        created.getTime(),
        "timezone",
        "Asia/Kolkata",
        created.getTime() + 1000,
      );
    client.sqlite
      .prepare(
        "insert into push_subscriptions (id, endpoint, p256dh, auth) values (?, ?, ?, ?)",
      )
      .run("push-1", "https://push.example.test/sub", "p256dh", "auth");

    const atSeven = new Date("2026-12-22T19:00:00+05:30");
    const first = await reminders.runReminders(atSeven);
    expect(first).toContain("comeback: skipped"); // VAPID is not configured in tests.

    const row = client.sqlite
      .prepare("select last_sent_date as lastSentDate from reminder_settings where key = 'comeback'")
      .get() as { lastSentDate: string };
    expect(row.lastSentDate).toBe("2026-12-22");

    const second = await reminders.runReminders(atSeven);
    expect(second).toBe("No reminders due");
  });
});
