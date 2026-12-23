import { and, asc, eq, gte, lt } from "drizzle-orm";
import { addDays, diffDays, formatInTimeZone, type ISODate } from "@/lib/dates";
import { ONBOARDING_KEYS } from "@/lib/onboarding";
import { getDb } from "@/server/db/context";
import {
  bodyMetrics,
  dailyEntries,
  learningSessions,
  pushSubscriptions,
  reminderSettings,
  settings,
  tasks,
  trackerLogs,
  transactions,
  wins,
  workouts,
} from "@/server/db/schema";
import { getAppSettings, getSetting } from "@/server/settings";
import { sendPush, type PushResult } from "@/server/integrations/push";
import { getCurrentUser } from "@/server/system/current-user";
import { addHook, type BudgetAlertPayload } from "./hooks";
import { localTimeHM, safeTimeZone, zonedDateTimeToUtc } from "./schedule";
import {
  AGENT_CHECKIN_KEY,
  AGENT_CHECKIN_TIME,
  AGENT_CHECKIN_TITLE,
  AGENT_CHECKIN_URL,
  QUIET_HOURS_DEFAULT_END,
  QUIET_HOURS_DEFAULT_START,
  QUIET_HOURS_END_KEY,
  QUIET_HOURS_START_KEY,
  checkinPushPayload,
  isInQuietHours,
} from "@/lib/agent-checkin";
import { getTodayCheckinGaps } from "@/server/agent/checkin";
import { setSetting } from "@/server/settings";

export const BUDGET_ALERT_KEY = "budget_alert";
export const COMEBACK_KEY = "comeback";
export const CHECKIN_KEY = AGENT_CHECKIN_KEY;
export const COMEBACK_TIME = "19:00";
export const COMEBACK_DAYS = [2, 3, 7] as const;
export const COMEBACK_MAX_AGE_DAYS = 14;

export type ComebackDay = (typeof COMEBACK_DAYS)[number];

export const COMEBACK_MESSAGES: Record<ComebackDay, { title: string; body: string }> = {
  2: { title: "Planvell check-in", body: "Day 2: log one thing today" },
  3: { title: "Planvell check-in", body: "Day 3: a task, a win or an expense" },
  7: { title: "Planvell check-in", body: "Day 7: one small step keeps the week going" },
};

export const REMINDER_DEFS = [
  {
    key: "daily_quest",
    label: "Morning daily quest",
    description: "A nudge before you start the day.",
    defaultTime: "07:00",
    defaultEnabled: true,
    title: "Daily quest",
    body: "Your daily quest is ready. Clear it before 23:59.",
    url: "/gym/quests",
  },
  {
    key: "habits",
    label: "Habits check-in",
    description: "Evening reminder to log habits and trackers.",
    defaultTime: "20:00",
    defaultEnabled: true,
    title: "Habits check-in",
    body: "Log today's habits and keep the streak alive.",
    url: "/hobbies",
  },
  {
    key: "journal",
    label: "Evening journal",
    description: "A quiet prompt to close the day.",
    defaultTime: "21:30",
    defaultEnabled: true,
    title: "Evening journal",
    body: "Take a minute to reflect on today.",
    url: "/daily",
  },
  {
    key: "screen-time",
    label: "Screen time",
    description: "Nightly reminder to log today's screen time.",
    defaultTime: "21:30",
    defaultEnabled: false,
    title: "Screen time",
    body: "Log today's screen time.",
    url: "/hobbies?screenTime=1",
  },
  {
    key: COMEBACK_KEY,
    label: "Comeback nudge",
    description: "A gentle push on day 2, 3 and 7 if you have not logged anything.",
    defaultTime: COMEBACK_TIME,
    defaultEnabled: true,
    title: COMEBACK_MESSAGES[2].title,
    body: COMEBACK_MESSAGES[2].body,
    url: "/dashboard",
  },
  {
    key: CHECKIN_KEY,
    label: "Evening check-in",
    description: "One push at the end of the day when habits, journal, workout or tasks are still open.",
    defaultTime: AGENT_CHECKIN_TIME,
    defaultEnabled: false,
    title: AGENT_CHECKIN_TITLE,
    body: "",
    url: AGENT_CHECKIN_URL,
  },
] as const;

export type ReminderSettingView = {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  time: string;
  scheduled: boolean;
};

/** Days between the account's local creation date and today (0 = created today). */
export function accountAgeDays(
  accountCreatedAt: Date,
  today: ISODate,
  timeZone: string,
): number {
  const createdDate = formatInTimeZone(accountCreatedAt, safeTimeZone(timeZone));
  return diffDays(today, createdDate);
}

export function comebackDayForAge(ageDays: number): ComebackDay | null {
  return (COMEBACK_DAYS as readonly number[]).includes(ageDays) ? (ageDays as ComebackDay) : null;
}

export function resolveAccountCreatedAt(
  firstSettingsWriteAt: Date | null,
  systemUserCreatedAt: Date | null,
): Date | null {
  if (firstSettingsWriteAt && systemUserCreatedAt) {
    return firstSettingsWriteAt.getTime() <= systemUserCreatedAt.getTime()
      ? firstSettingsWriteAt
      : systemUserCreatedAt;
  }
  return firstSettingsWriteAt ?? systemUserCreatedAt ?? null;
}

export type ComebackEvaluationInput = {
  accountCreatedAt: Date | null;
  today: ISODate;
  timeZone: string;
  onboardingStatus: string | null;
  hasPushSubscription: boolean;
  loggedToday: boolean;
  reminderEnabled: boolean;
  /** Configured reminder time, "HH:MM". */
  time: string;
  currentTime: string;
  lastSentDate: string | null;
};

export type ComebackEvaluation = {
  eligible: boolean;
  day: ComebackDay | null;
  reason?: string;
};

/** Pure eligibility/day math for the comeback reminder. */
export function evaluateComeback(input: ComebackEvaluationInput): ComebackEvaluation {
  if (!input.reminderEnabled) return { eligible: false, day: null, reason: "disabled" };
  if (input.time !== input.currentTime) return { eligible: false, day: null, reason: "time" };
  if (input.lastSentDate === input.today) {
    return { eligible: false, day: null, reason: "sent" };
  }
  if (!input.accountCreatedAt) return { eligible: false, day: null, reason: "no_account_date" };
  if (!input.hasPushSubscription) return { eligible: false, day: null, reason: "no_push" };
  if (input.loggedToday) return { eligible: false, day: null, reason: "logged" };

  const ageDays = accountAgeDays(input.accountCreatedAt, input.today, input.timeZone);
  if (ageDays > COMEBACK_MAX_AGE_DAYS) return { eligible: false, day: null, reason: "old" };
  if (!input.onboardingStatus && ageDays > COMEBACK_MAX_AGE_DAYS) {
    return { eligible: false, day: null, reason: "legacy" };
  }
  const day = comebackDayForAge(ageDays);
  if (!day) return { eligible: false, day: null, reason: "day" };
  return { eligible: true, day, reason: undefined };
}

async function firstSettingsWriteAt(): Promise<Date | null> {
  const db = await getDb();
  const row = db
    .select({ updatedAt: settings.updatedAt })
    .from(settings)
    .orderBy(asc(settings.updatedAt))
    .limit(1)
    .get();
  return row?.updatedAt ?? null;
}

async function currentAccountCreatedAt(): Promise<Date | null> {
  const [firstWrite, user] = await Promise.all([firstSettingsWriteAt(), getCurrentUser()]);
  return resolveAccountCreatedAt(firstWrite, user?.createdAt ?? null);
}

async function hasAnyToday(db: Awaited<ReturnType<typeof getDb>>, today: ISODate): Promise<boolean> {
  const exists = async (query: Promise<Array<{ id: string }>>) => (await query).length > 0;
  return (
    (await exists(db.select({ id: dailyEntries.date }).from(dailyEntries).where(eq(dailyEntries.date, today)).limit(1))) ||
    (await exists(db.select({ id: wins.id }).from(wins).where(eq(wins.date, today)).limit(1))) ||
    (await exists(db.select({ id: trackerLogs.id }).from(trackerLogs).where(eq(trackerLogs.date, today)).limit(1))) ||
    (await exists(db.select({ id: transactions.id }).from(transactions).where(eq(transactions.date, today)).limit(1))) ||
    (await exists(db.select({ id: workouts.id }).from(workouts).where(eq(workouts.date, today)).limit(1))) ||
    (await exists(db.select({ id: learningSessions.id }).from(learningSessions).where(eq(learningSessions.date, today)).limit(1))) ||
    (await exists(db.select({ id: bodyMetrics.id }).from(bodyMetrics).where(eq(bodyMetrics.date, today)).limit(1)))
  );
}

async function loggedAnythingToday(
  db: Awaited<ReturnType<typeof getDb>>,
  today: ISODate,
  timeZone: string,
): Promise<boolean> {
  if (await hasAnyToday(db, today)) return true;
  const zone = safeTimeZone(timeZone);
  const start = zonedDateTimeToUtc(today, { hour: 0, minute: 0 }, zone);
  const end = zonedDateTimeToUtc(addDays(today, 1), { hour: 0, minute: 0 }, zone);
  const doneTask = await db
    .select({ id: tasks.id })
    .from(tasks)
    .where(and(gte(tasks.doneAt, start), lt(tasks.doneAt, end)))
    .limit(1);
  return doneTask.length > 0;
}

async function hasPushSubscription(db: Awaited<ReturnType<typeof getDb>>): Promise<boolean> {
  const rows = await db.select({ id: pushSubscriptions.id }).from(pushSubscriptions).limit(1);
  return rows.length > 0;
}

export async function getReminderSettingsView(): Promise<ReminderSettingView[]> {
  const db = await getDb();
  const rows = await db.select().from(reminderSettings);
  const map = new Map(rows.map((row) => [row.key, row]));
  const views: ReminderSettingView[] = REMINDER_DEFS.map((def) => {
    const row = map.get(def.key);
    return {
      key: def.key,
      label: def.label,
      description: def.description,
      enabled: row?.enabled ?? def.defaultEnabled,
      time: row?.time || def.defaultTime,
      scheduled: true,
    };
  });
  const budget = map.get(BUDGET_ALERT_KEY);
  views.push({
    key: BUDGET_ALERT_KEY,
    label: "Budget alerts",
    description: "Push when a budget crosses its warning or limit.",
    enabled: budget?.enabled ?? true,
    time: "",
    scheduled: false,
  });
  return views;
}

export async function saveReminderSetting(
  key: string,
  enabled: boolean,
  time: string,
): Promise<void> {
  const db = await getDb();
  await db
    .insert(reminderSettings)
    .values({ key, enabled, time })
    .onConflictDoUpdate({
      target: reminderSettings.key,
      set: { enabled, time, updatedAt: new Date() },
    });
}

async function runComebackReminder(
  now: Date,
  zone: string,
  today: ISODate,
  currentTime: string,
  map: Map<string, typeof reminderSettings.$inferSelect>,
): Promise<string | null> {
  const row = map.get(COMEBACK_KEY);
  const enabled = row?.enabled ?? true;
  const time = row?.time || COMEBACK_TIME;
  if (!enabled || time !== currentTime || row?.lastSentDate === today) return null;

  const db = await getDb();
  const [accountCreatedAt, onboardingStatus, subscribed, logged] = await Promise.all([
    currentAccountCreatedAt(),
    getSetting(ONBOARDING_KEYS.status),
    hasPushSubscription(db),
    loggedAnythingToday(db, today, zone),
  ]);

  const evaluation = evaluateComeback({
    accountCreatedAt,
    today,
    timeZone: zone,
    onboardingStatus,
    hasPushSubscription: subscribed,
    loggedToday: logged,
    reminderEnabled: enabled,
    time,
    currentTime,
    lastSentDate: row?.lastSentDate ?? null,
  });
  if (!evaluation.eligible || !evaluation.day) return null;

  const message = COMEBACK_MESSAGES[evaluation.day];
  const result = await sendPush(message.title, message.body, "/dashboard");
  await db
    .insert(reminderSettings)
    .values({ key: COMEBACK_KEY, enabled, time, lastSentDate: today })
    .onConflictDoUpdate({
      target: reminderSettings.key,
      set: { lastSentDate: today, updatedAt: new Date() },
    });
  return result.skipped ? `${COMEBACK_KEY}: skipped` : `${COMEBACK_KEY}: sent ${result.sent}`;
}

export async function getQuietHours(): Promise<{ start: string; end: string }> {
  const [start, end] = await Promise.all([
    getSetting(QUIET_HOURS_START_KEY),
    getSetting(QUIET_HOURS_END_KEY),
  ]);
  return {
    start: start?.trim() || QUIET_HOURS_DEFAULT_START,
    end: end?.trim() || QUIET_HOURS_DEFAULT_END,
  };
}

export async function saveQuietHours(start: string, end: string): Promise<void> {
  const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timeRe.test(start) || !timeRe.test(end)) {
    throw new Error("Use a 24-hour time like 22:00 or 07:00.");
  }
  await setSetting(QUIET_HOURS_START_KEY, start);
  await setSetting(QUIET_HOURS_END_KEY, end);
}

async function runEveningCheckin(
  now: Date,
  zone: string,
  today: ISODate,
  currentTime: string,
  map: Map<string, typeof reminderSettings.$inferSelect>,
): Promise<string | null> {
  const def = REMINDER_DEFS.find((item) => item.key === CHECKIN_KEY);
  if (!def) return null;
  const row = map.get(CHECKIN_KEY);
  const enabled = row?.enabled ?? def.defaultEnabled;
  const time = row?.time || def.defaultTime;
  if (!enabled || time !== currentTime || row?.lastSentDate === today) return null;
  const quiet = await getQuietHours();
  if (isInQuietHours(currentTime, quiet.start, quiet.end)) return null;

  const { gaps } = await getTodayCheckinGaps(today);
  if (gaps.length === 0) return null;

  const payload = checkinPushPayload(gaps);
  const result = await sendPush(payload.title, payload.body, payload.url);
  const db = await getDb();
  await db
    .insert(reminderSettings)
    .values({ key: CHECKIN_KEY, enabled, time, lastSentDate: today })
    .onConflictDoUpdate({
      target: reminderSettings.key,
      set: { lastSentDate: today, updatedAt: new Date() },
    });
  return result.skipped ? `${CHECKIN_KEY}: skipped` : `${CHECKIN_KEY}: sent ${result.sent}`;
}

export async function runReminders(
  now: Date = new Date(),
  context?: { date?: string; timezone?: string; userId?: string | null },
): Promise<string> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const zone = safeTimeZone(context?.timezone ?? timezone);
  const today = context?.date ?? formatInTimeZone(now, zone);
  const currentTime = localTimeHM(now, zone);
  const rows = await db.select().from(reminderSettings);
  const map = new Map(rows.map((row) => [row.key, row]));
  const actions: string[] = [];

  for (const def of REMINDER_DEFS) {
    if (def.key === COMEBACK_KEY || def.key === CHECKIN_KEY) continue;
    const row = map.get(def.key);
    const enabled = row?.enabled ?? def.defaultEnabled;
    const time = row?.time || def.defaultTime;
    if (!enabled || time !== currentTime || row?.lastSentDate === today) continue;

    const result = await sendPush(def.title, def.body, def.url);
    await db
      .insert(reminderSettings)
      .values({ key: def.key, enabled, time, lastSentDate: today })
      .onConflictDoUpdate({
        target: reminderSettings.key,
        set: { lastSentDate: today, updatedAt: new Date() },
      });
    actions.push(result.skipped ? `${def.key}: skipped` : `${def.key}: sent ${result.sent}`);
  }

  const comeback = await runComebackReminder(now, zone, today, currentTime, map);
  if (comeback) actions.push(comeback);

  const checkin = await runEveningCheckin(now, zone, today, currentTime, map);
  if (checkin) actions.push(checkin);

  return actions.length > 0 ? actions.join(", ") : "No reminders due";
}

export async function notifyBudgetAlert(payload: BudgetAlertPayload): Promise<PushResult | null> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(reminderSettings)
    .where(eq(reminderSettings.key, BUDGET_ALERT_KEY))
    .limit(1);
  const enabled = rows[0]?.enabled ?? true;
  if (!enabled) return null;

  const percent =
    payload.percent ??
    (payload.spentPaise != null && payload.limitPaise
      ? Math.round((payload.spentPaise / payload.limitPaise) * 100)
      : undefined);
  const title =
    payload.title ??
    (payload.categoryName ? `Budget alert: ${payload.categoryName}` : "Budget alert");
  const body =
    payload.body ??
    (percent != null
      ? `You've used ${percent}% of this month's budget.`
      : "A budget is close to its limit.");
  return sendPush(title, body, payload.url ?? "/finance");
}

export function registerReminderHooks(): void {
  addHook("budgetAlert", async (payload) => {
    await notifyBudgetAlert(payload);
  });
}
