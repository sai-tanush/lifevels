import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { quests, settings } from "@/server/db/schema";
import { DEFAULT_TIMEZONE, todayISO } from "@/lib/dates";
import { computeStreak, type StreakInfo } from "./streak";

/** Dates on which the daily quest was cleared — the System streak. */
export async function getClearedQuestDates(): Promise<string[]> {
  const db = await getDb();
  const rows = await db
    .select({ date: quests.date })
    .from(quests)
    .where(eq(quests.status, "cleared"));
  return rows.map((row) => row.date);
}

export async function getGymStreak(date?: string): Promise<StreakInfo> {
  const db = await getDb();
  const today = date ?? todayISO(await resolveTimezoneSync());
  const rows = db
    .select({ date: quests.date })
    .from(quests)
    .where(eq(quests.status, "cleared"))
    .all();
  const dates = rows.map((row) => row.date).filter((d) => d <= today);
  return computeStreak(dates, today);
}

async function resolveTimezoneSync(): Promise<string> {
  const db = await getDb();
  try {
    const row = db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, "timezone"))
      .get();
    return row?.value?.trim() || DEFAULT_TIMEZONE;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Synchronous streak read used inside award() so the check-and-insert stays
 * atomic on better-sqlite3's single connection (prevents duplicate events
 * when two RSC segments call ensureGymSystem concurrently).
 */
export async function getGymStreakSync(date?: string): Promise<StreakInfo> {
  const db = await getDb();
  const today = date ?? todayISO(await resolveTimezoneSync());
  const rows = db
    .select({ date: quests.date })
    .from(quests)
    .where(eq(quests.status, "cleared"))
    .all();
  const dates = rows.map((row) => row.date).filter((d) => d <= today);
  return computeStreak(dates, today);
}
