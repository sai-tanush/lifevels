import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { settings } from "@/server/db/schema";
import {
  isVoiceEngine,
  isVoiceLanguage,
  isVoiceModelId,
  parseVoiceSettings,
  VOICE_SETTING_KEYS,
  type VoiceSettings,
} from "@/lib/voice/models";

async function upsert(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

export async function getVoiceSettings(): Promise<VoiceSettings> {
  const db = await getDb();
  const rows = await db.select().from(settings);
  const map: Record<string, string | undefined> = {};
  for (const row of rows) map[row.key] = row.value;
  return parseVoiceSettings(map);
}

export async function saveVoiceSettings(input: VoiceSettings): Promise<void> {
  if (!isVoiceEngine(input.engine)) throw new Error("Choose a voice engine.");
  if (!isVoiceModelId(input.model)) throw new Error("Choose a voice model.");
  if (!isVoiceLanguage(input.language)) throw new Error("Choose a voice language.");
  if (typeof input.autoSend !== "boolean") throw new Error("Choose whether to send automatically.");
  await upsert(VOICE_SETTING_KEYS.engine, input.engine);
  await upsert(VOICE_SETTING_KEYS.model, input.model);
  await upsert(VOICE_SETTING_KEYS.language, input.language);
  await upsert(VOICE_SETTING_KEYS.autoSend, input.autoSend ? "true" : "false");
}

/** Small helper used by tests and the settings page to clear a saved voice row. */
export async function removeVoiceSetting(key: string): Promise<void> {
  const db = await getDb();
  await db.delete(settings).where(eq(settings.key, key));
}
