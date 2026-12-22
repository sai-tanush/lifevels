import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { settings } from "@/server/db/schema";
import { DEFAULT_TIMEZONE } from "@/lib/dates";

export const SETTING_KEYS = {
  timezone: "timezone",
  weekStart: "week_start",
  currency: "currency",
} as const;

export type AppSettings = {
  timezone: string;
  /** 1 = Monday (fixed by DESIGN.md). */
  weekStart: number;
  /** Fixed to INR for now. */
  currency: string;
};

export async function getAppSettings(): Promise<AppSettings> {
  const db = await getDb();
  const rows = await db.select().from(settings);
  const map = new Map(rows.map((row) => [row.key, row.value]));
  return {
    timezone: map.get(SETTING_KEYS.timezone) ?? DEFAULT_TIMEZONE,
    weekStart: Number(map.get(SETTING_KEYS.weekStart) ?? 1) || 1,
    currency: map.get(SETTING_KEYS.currency) ?? "INR",
  };
}

export async function getSetting(key: string): Promise<string | null> {
  const db = await getDb();
  const [row] = await db
    .select({ value: settings.value })
    .from(settings)
    .where(eq(settings.key, key))
    .limit(1);
  return row?.value ?? null;
}

export async function deleteSetting(key: string): Promise<void> {
  const db = await getDb();
  await db.delete(settings).where(eq(settings.key, key));
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({
      target: settings.key,
      set: { value, updatedAt: new Date() },
    });
}
