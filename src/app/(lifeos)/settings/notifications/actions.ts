"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { BUDGET_ALERT_KEY, COMEBACK_KEY, saveReminderSetting } from "@/server/jobs/reminders";

const reminderKeys = [
  "daily_quest",
  "habits",
  "journal",
  "screen-time",
  COMEBACK_KEY,
  BUDGET_ALERT_KEY,
] as const;

const inputSchema = z.object({
  key: z.enum(reminderKeys),
  enabled: z.boolean(),
  time: z.string().trim().optional(),
});

const timeSchema = /^([01]\d|2[0-3]):[0-5]\d$/;

export type ReminderSaveResult = { ok: true } | { ok: false; error: string };

export async function saveReminderSettingAction(input: {
  key: string;
  enabled: boolean;
  time?: string;
}): Promise<ReminderSaveResult> {
  const parsed = inputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Unknown reminder." };
  }
  const { key, enabled } = parsed.data;
  let time = parsed.data.time ?? "";

  if (key === BUDGET_ALERT_KEY) {
    time = "00:00";
  } else {
    if (!timeSchema.test(time)) {
      return { ok: false, error: "Use a 24-hour time like 07:00." };
    }
  }

  try {
    await saveReminderSetting(key, enabled, time);
    revalidatePath("/settings/notifications");
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not save reminder. Try again." };
  }
}
