import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { GYM_STATS, settings, type GymStat } from "@/server/db/schema";

export const HUNTER_NAME_KEY = "profile_name";
export const STAT_ALLOCATIONS_KEY = "hunter.stat_allocations";
export const HUNTER_TITLE_KEY = "hunter.selected_title";
export const DEFAULT_HUNTER_NAME = "Hunter";

export type StatMap = Record<GymStat, number>;

export function emptyStatMap(): StatMap {
  return { STR: 0, AGI: 0, VIT: 0, END: 0 };
}

export async function getSettingValue(key: string): Promise<string | null> {
  const db = await getDb();
  const row = db.select({ value: settings.value }).from(settings).where(eq(settings.key, key)).get();
  return row?.value ?? null;
}

export async function setSettingValue(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

export async function getHunterName(): Promise<string> {
  const raw = await getSettingValue(HUNTER_NAME_KEY);
  const name = raw?.trim();
  return name ? name.slice(0, 40) : DEFAULT_HUNTER_NAME;
}

export async function setHunterName(name: string): Promise<void> {
  await setSettingValue(HUNTER_NAME_KEY, name.trim().slice(0, 40));
}

export async function getHunterTitle(): Promise<string | null> {
  const raw = await getSettingValue(HUNTER_TITLE_KEY);
  const title = raw?.trim();
  return title ? title.slice(0, 40) : null;
}

export async function setHunterTitle(title: string): Promise<void> {
  await setSettingValue(HUNTER_TITLE_KEY, title.trim().slice(0, 40));
}

export async function getStatAllocations(): Promise<StatMap> {
  const raw = await getSettingValue(STAT_ALLOCATIONS_KEY);
  const map = emptyStatMap();
  if (!raw) return map;
  try {
    const parsed = JSON.parse(raw) as Partial<Record<string, unknown>>;
    for (const stat of GYM_STATS) {
      const value = Number(parsed[stat]);
      map[stat] = Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
    }
  } catch {
    // ignore corrupt setting
  }
  return map;
}

export async function setStatAllocations(map: StatMap): Promise<void> {
  await setSettingValue(STAT_ALLOCATIONS_KEY, JSON.stringify(map));
}
