import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AGENT_CHECKIN_KEY,
  AGENT_CHECKIN_TIME,
  AGENT_CHECKIN_TITLE,
  AGENT_CHECKIN_URL,
  checkinPushPayload,
  computeCheckinGaps,
  isInQuietHours,
} from "@/lib/agent-checkin";

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-checkin-test-"));
process.env.DATABASE_PATH = path.join(tmpDir, "test.db");

type DbClient = typeof import("@/server/db/client");
type SchemaModule = typeof import("@/server/db/schema");
type Reminders = typeof import("./reminders");
type CheckinModule = typeof import("@/server/agent/checkin");
type DailyService = typeof import("@/server/services/daily");
type TaskService = typeof import("@/server/services/tasks");

let dbClient: DbClient;
let schema: SchemaModule;
let reminders: Reminders;
let checkin: CheckinModule;
let dailyService: DailyService;
let taskService: TaskService;

const TODAY = "2027-06-01"; // Tuesday
const AT_2100 = new Date("2027-06-01T21:00:00+05:30");
const NEXT_DAY_2100 = new Date("2027-06-02T21:00:00+05:30");

beforeAll(async () => {
  (await import("@/server/db/migrate")).runMigrations();
  dbClient = await import("@/server/db/client");
  schema = await import("@/server/db/schema");
  const { seedDefaultsOnFirstBoot } = await import("@/server/db/seed");
  seedDefaultsOnFirstBoot(dbClient.db);
  dbClient.sqlite.exec(`
    insert into trackers (id, name, kind, unit, target_value) values
      ('test-reading', 'Reading', 'count', 'pages', 20),
      ('test-meditation', 'Meditation', 'bool', '', 1);
  `);
  reminders = await import("./reminders");
  checkin = await import("@/server/agent/checkin");
  dailyService = await import("@/server/services/daily");
  taskService = await import("@/server/services/tasks");
});

beforeEach(async () => {
  dbClient.sqlite.exec(`
    delete from reminder_settings;
    delete from tracker_logs;
    delete from daily_entries;
    delete from tasks;
    delete from workouts;
    delete from settings where key in ('gym.planned_days', 'notifications.quiet_hours_start', 'notifications.quiet_hours_end');
  `);
  await checkin.setPlannedGymDays([]);
  await reminders.saveQuietHours("22:00", "07:00");
  for (const [key, time] of [
    ["daily_quest", "07:00"],
    ["habits", "20:00"],
    ["journal", "21:30"],
    ["screen-time", "21:30"],
    ["comeback", "19:00"],
  ]) {
    dbClient.db
      .insert(schema.reminderSettings)
      .values({ key, enabled: false, time })
      .run();
  }
});

afterAll(() => {
  try {
    dbClient.sqlite.close();
  } catch {
    // already closed
  }
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function trackerId(name: string): string {
  const row = dbClient.db
    .select()
    .from(schema.trackers)
    .all()
    .find((tracker) => tracker.name === name);
  if (!row) throw new Error(`Missing tracker ${name}`);
  return row.id;
}

async function fillToday(): Promise<void> {
  await dailyService.setTrackerLogValue(trackerId("Reading"), TODAY, 20);
  await dailyService.setTrackerLogValue(trackerId("Meditation"), TODAY, 1);
  await dailyService.saveDailyEntry(TODAY, { journal: "Finished the report." });
  dbClient.db
    .insert(schema.workouts)
    .values({ date: TODAY, type: "strength" })
    .run();
}

describe("evening check-in gaps", () => {
  it("computes each kind of gap and ignores closed or done items", () => {
    expect(
      computeCheckinGaps({
        habitNamesNotLogged: [],
        journalEmpty: false,
        workoutMissing: false,
        openTasksDue: [],
      }),
    ).toEqual([]);
    const gaps = computeCheckinGaps({
      habitNamesNotLogged: ["Reading", "Meditation", "Walking", "Water"],
      journalEmpty: true,
      workoutMissing: true,
      openTasksDue: ["Pay bill", "Call bank"],
    });
    expect(gaps.map((gap) => gap.kind)).toEqual(["habits", "journal", "workout", "tasks"]);
    expect(gaps[0].label).toContain("Reading, Meditation, Walking +1 more");
    expect(gaps[3].label).toBe("2 tasks due today");
    const payload = checkinPushPayload(gaps);
    expect(payload).toEqual({
      title: AGENT_CHECKIN_TITLE,
      body: "Habits not logged, journal empty, workout planned, 2 tasks due.",
      url: AGENT_CHECKIN_URL,
    });
  });

  it("collects today's gaps from existing services and clears them once logged", async () => {
    const weekday = checkin.weekdayMondayFirst(TODAY);
    await checkin.setPlannedGymDays([weekday]);
    const task = await taskService.createTask({
      title: "Pay bill",
      description: null,
      dueDate: TODAY,
      priority: "medium",
      status: "todo",
    });

    const initial = await checkin.getTodayCheckinGaps(TODAY);
    expect(initial.journalEmpty).toBe(true);
    expect(initial.workoutMissing).toBe(true);
    expect(initial.habitNamesNotLogged).toEqual(
      expect.arrayContaining(["Reading", "Meditation"]),
    );
    expect(initial.openTasksDue).toEqual(["Pay bill"]);
    expect(initial.gaps.map((gap) => gap.kind)).toEqual(["habits", "journal", "workout", "tasks"]);

    await fillToday();
    await taskService.setTaskStatus(task.id, "done");
    const cleared = await checkin.getTodayCheckinGaps(TODAY);
    expect(cleared.gaps).toEqual([]);
    expect(cleared.habitNamesNotLogged).toEqual([]);
    expect(cleared.openTasksDue).toEqual([]);
  });
});

describe("evening check-in reminder", () => {
  it("is off by default at 21:00", async () => {
    const row = (await reminders.getReminderSettingsView()).find(
      (item) => item.key === AGENT_CHECKIN_KEY,
    );
    expect(row).toMatchObject({ enabled: false, time: AGENT_CHECKIN_TIME, scheduled: true });
  });

  it("sends at most once per day and skips the next day only after that day's time", async () => {
    await reminders.saveReminderSetting(AGENT_CHECKIN_KEY, true, "21:00");
    await checkin.setPlannedGymDays([checkin.weekdayMondayFirst(TODAY)]);

    const first = await reminders.runReminders(AT_2100);
    expect(first).toContain(`${AGENT_CHECKIN_KEY}:`);
    const rowAfterFirst = dbClient.db
      .select()
      .from(schema.reminderSettings)
      .all()
      .find((row) => row.key === AGENT_CHECKIN_KEY);
    expect(rowAfterFirst?.lastSentDate).toBe(TODAY);

    const again = await reminders.runReminders(new Date("2027-06-01T21:30:00+05:30"));
    expect(again).toBe("No reminders due");

    const nextDay = await reminders.runReminders(NEXT_DAY_2100);
    expect(nextDay).toContain(`${AGENT_CHECKIN_KEY}:`);
    const rowAfterNext = dbClient.db
      .select()
      .from(schema.reminderSettings)
      .all()
      .find((row) => row.key === AGENT_CHECKIN_KEY);
    expect(rowAfterNext?.lastSentDate).toBe("2027-06-02");
  });

  it("sends nothing when there are no gaps and does not mark the day sent", async () => {
    await reminders.saveReminderSetting(AGENT_CHECKIN_KEY, true, "21:00");
    await fillToday();
    const result = await reminders.runReminders(AT_2100);
    expect(result).toBe("No reminders due");
    const row = dbClient.db
      .select()
      .from(schema.reminderSettings)
      .all()
      .find((item) => item.key === AGENT_CHECKIN_KEY);
    expect(row?.lastSentDate ?? null).toBeNull();
  });

  it("respects quiet hours across midnight", async () => {
    expect(isInQuietHours("23:00", "22:00", "07:00")).toBe(true);
    expect(isInQuietHours("06:59", "22:00", "07:00")).toBe(true);
    expect(isInQuietHours("07:00", "22:00", "07:00")).toBe(false);
    expect(isInQuietHours("21:59", "22:00", "07:00")).toBe(false);
    expect(isInQuietHours("12:00", "13:00", "14:00")).toBe(false);
    expect(isInQuietHours("13:30", "13:00", "14:00")).toBe(true);
    expect(isInQuietHours("09:00", "09:00", "09:00")).toBe(false);

    await reminders.saveReminderSetting(AGENT_CHECKIN_KEY, true, "21:00");
    await reminders.saveQuietHours("20:00", "22:00");
    const result = await reminders.runReminders(AT_2100);
    expect(result).toBe("No reminders due");
    const row = dbClient.db
      .select()
      .from(schema.reminderSettings)
      .all()
      .find((item) => item.key === AGENT_CHECKIN_KEY);
    expect(row?.lastSentDate ?? null).toBeNull();

    // Once quiet hours end, the next day's check-in goes out.
    await reminders.saveReminderSetting(AGENT_CHECKIN_KEY, true, "07:00");
    await reminders.saveQuietHours("22:00", "07:00");
    const nextMorning = await reminders.runReminders(new Date("2027-06-02T07:00:00+05:30"));
    expect(nextMorning).toContain(`${AGENT_CHECKIN_KEY}:`);
  });
});
