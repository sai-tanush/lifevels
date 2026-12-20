import { eq } from "drizzle-orm";
import { db } from "@/server/db/client";
import { quests } from "@/server/db/schema";
import { todayISO } from "@/lib/dates";
import { getAppSettings } from "@/server/settings";
import { computeStreak, type StreakInfo } from "./streak";

/** Dates on which the daily quest was cleared — the System streak. */
export async function getClearedQuestDates(): Promise<string[]> {
  const rows = await db
    .select({ date: quests.date })
    .from(quests)
    .where(eq(quests.status, "cleared"));
  return rows.map((row) => row.date);
}

export async function getGymStreak(date?: string): Promise<StreakInfo> {
  const today = date ?? todayISO((await getAppSettings()).timezone);
  const dates = (await getClearedQuestDates()).filter((d) => d <= today);
  return computeStreak(dates, today);
}
