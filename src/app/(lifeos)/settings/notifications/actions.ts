"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  BUDGET_ALERT_KEY,
  CHECKIN_KEY,
  COMEBACK_KEY,
  saveReminderSetting,
  saveQuietHours,
} from "@/server/jobs/reminders";

import { setPlannedGymDays } from "@/server/agent/checkin";

const reminderKeys = [
  "daily_quest",
  "habits",
  "journal",
  "screen-time",
  COMEBACK_KEY,
  BUDGET_ALERT_KEY,
  CHECKIN_KEY,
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


const quietHoursSchema = z.object({
  start: z.string().trim(),
  end: z.string().trim(),
});

export async function saveQuietHoursAction(input: {
  start: string;
  end: string;
}): Promise<ReminderSaveResult> {
  const parsed = quietHoursSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Use a 24-hour time like 22:00." };
  try {
    await saveQuietHours(parsed.data.start, parsed.data.end);
    revalidatePath("/settings/notifications");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof Error ? error.message : "Could not save quiet hours. Try again.",
    };
  }
}


const gymDaysSchema = z.array(z.number().int().min(1).max(7)).max(7);

export async function saveGymPlannedDaysAction(days: number[]): Promise<ReminderSaveResult> {
  const parsed = gymDaysSchema.safeParse(days);
  if (!parsed.success) return { ok: false, error: "Choose valid gym days." };
  try {
    await setPlannedGymDays(parsed.data);
    revalidatePath("/settings/notifications");
    return { ok: true };
  } catch {
    return { ok: false, error: "Could not save gym days. Try again." };
  }
}
