import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { reminderSettings } from "@/server/db/schema";
import { formatInTimeZone } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { sendPush, type PushResult } from "@/server/integrations/push";
import { addHook, type BudgetAlertPayload } from "./hooks";
import { localTimeHM, safeTimeZone } from "./schedule";

export const BUDGET_ALERT_KEY = "budget_alert";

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
] as const;

export type ReminderSettingView = {
  key: string;
  label: string;
  description: string;
  enabled: boolean;
  time: string;
  scheduled: boolean;
};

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

export async function runReminders(now: Date = new Date()): Promise<string> {
  const db = await getDb();
  const { timezone } = await getAppSettings();
  const zone = safeTimeZone(timezone);
  const today = formatInTimeZone(now, zone);
  const currentTime = localTimeHM(now, zone);
  const rows = await db.select().from(reminderSettings);
  const map = new Map(rows.map((row) => [row.key, row]));
  const actions: string[] = [];

  for (const def of REMINDER_DEFS) {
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
