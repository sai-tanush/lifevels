import { eq } from "drizzle-orm";
import { userAgentDailyCapKey } from "@/server/admin/users/keys";
import { getCurrentUserId, getDb } from "@/server/db/context";
import { settings } from "@/server/db/schema";
import { systemDb } from "@/server/system/client";
import { systemSettings } from "@/server/system/schema";
import {
  AGENT_DAILY_CAP_DEFAULT,
  AGENT_DAILY_CAP_MAX,
  AGENT_MODEL_KEYS,
  AGENT_PROVIDERS,
  isAgentProviderId,
  type AgentProviderId,
} from "@/lib/agent-models";
import { decryptAgentKey, encryptAgentKey, keyLast4 } from "./crypto";
import { assertAgentBaseUrl } from "./ssrf";

export type AgentModelSettings = {
  provider: AgentProviderId;
  model: string;
  baseUrl: string;
  dailyCap: number;
  enabled: boolean;
  hasKey: boolean;
  keyLast4: string | null;
  voiceLanguage: string;
  configured: boolean;
};

export type AgentModelRuntime = {
  provider: AgentProviderId;
  model: string;
  baseUrl: string;
  dailyCap: number;
  enabled: boolean;
  apiKey: string;
};

async function readSettingsMap(): Promise<Map<string, string>> {
  const db = await getDb();
  const rows = await db.select().from(settings);
  return new Map(rows.map((row) => [row.key, row.value]));
}

function validProvider(value: string | undefined): AgentProviderId {
  return value && isAgentProviderId(value) ? value : "anthropic";
}

function validDailyCap(value: string | undefined): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) return AGENT_DAILY_CAP_DEFAULT;
  return Math.min(AGENT_DAILY_CAP_MAX, parsed);
}

async function readAdminDailyCap(): Promise<number | null> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return null;
    const row = systemDb
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, userAgentDailyCapKey(userId)))
      .get();
    if (!row) return null;
    const parsed = Number(row.value);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > AGENT_DAILY_CAP_MAX) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function getAgentModelSettings(): Promise<AgentModelSettings> {
  const map = await readSettingsMap();
  const adminDailyCap = await readAdminDailyCap();
  const userDailyCap = validDailyCap(map.get(AGENT_MODEL_KEYS.dailyCap));
  const dailyCap = adminDailyCap === null ? userDailyCap : Math.min(adminDailyCap, userDailyCap);
  const provider = validProvider(map.get(AGENT_MODEL_KEYS.provider));
  const model = map.get(AGENT_MODEL_KEYS.model)?.trim() ?? "";
  const baseUrl = provider === "openai_compatible" ? (map.get(AGENT_MODEL_KEYS.baseUrl) ?? "") : "";
  const keyEnc = map.get(AGENT_MODEL_KEYS.keyEnc)?.trim() ?? "";
  const hasKey = keyEnc.length > 0;
  const keyLast4Value = map.get(AGENT_MODEL_KEYS.keyLast4)?.trim() ?? "";
  const enabled = map.get(AGENT_MODEL_KEYS.enabled) !== "false";
  const configured = Boolean(
    model.trim() && hasKey && (provider !== "openai_compatible" || baseUrl.trim()),
  );
  return {
    provider,
    model,
    baseUrl,
    dailyCap,
    enabled,
    hasKey,
    keyLast4: hasKey ? keyLast4Value || null : null,
    voiceLanguage: map.get(AGENT_MODEL_KEYS.voiceLanguage)?.trim() ?? "",
    configured,
  };
}

/** Server-only runtime config; decrypts the key for a provider call. Never return this. */
export async function getAgentModelRuntime(): Promise<AgentModelRuntime | null> {
  const view = await getAgentModelSettings();
  if (!view.configured) return null;
  const map = await readSettingsMap();
  const keyEnc = map.get(AGENT_MODEL_KEYS.keyEnc);
  if (!keyEnc) return null;
  let apiKey: string;
  try {
    apiKey = decryptAgentKey(keyEnc);
  } catch {
    return null;
  }
  return {
    provider: view.provider,
    model: view.model,
    baseUrl: view.baseUrl,
    dailyCap: view.dailyCap,
    enabled: view.enabled,
    apiKey,
  };
}

async function upsert(key: string, value: string): Promise<void> {
  const db = await getDb();
  await db
    .insert(settings)
    .values({ key, value })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedAt: new Date() } });
}

async function remove(key: string): Promise<void> {
  const db = await getDb();
  await db.delete(settings).where(eq(settings.key, key));
}

export type SaveAgentModelInput = {
  provider: AgentProviderId;
  model: string;
  baseUrl: string;
  dailyCap: number;
  enabled: boolean;
  /** Omit or empty to keep the existing key. */
  apiKey?: string;
  voiceLanguage?: string;
};

/** Saves settings. The key is encrypted before touching the database. */
export async function saveAgentModelSettings(input: SaveAgentModelInput): Promise<void> {
  if (!AGENT_PROVIDERS.includes(input.provider)) throw new Error("Choose a provider.");
  const model = input.model.trim();
  if (!model) throw new Error("Enter a model name.");
  if (model.length > 120) throw new Error("Keep the model name under 120 characters.");
  const dailyCap = Number(input.dailyCap);
  if (!Number.isInteger(dailyCap) || dailyCap < 1 || dailyCap > AGENT_DAILY_CAP_MAX) {
    throw new Error(`Set a daily call cap between 1 and ${AGENT_DAILY_CAP_MAX}.`);
  }
  let baseUrl = "";
  if (input.provider === "openai_compatible") {
    baseUrl = await assertAgentBaseUrl(input.baseUrl);
  }
  const voiceLanguage = (input.voiceLanguage ?? "").trim();
  if (voiceLanguage && !/^[A-Za-z]{2,8}(-[A-Za-z0-9]{2,8})*$/.test(voiceLanguage)) {
    throw new Error("Use a language code like en-IN or en.");
  }
  if (voiceLanguage.length > 35) throw new Error("Keep the language code short.");

  const apiKey = (input.apiKey ?? "").trim();
  let encryptedKey: string | null = null;
  if (apiKey) {
    if (apiKey.length > 500) throw new Error("That key is too long.");
    encryptedKey = encryptAgentKey(apiKey);
  }

  await upsert(AGENT_MODEL_KEYS.provider, input.provider);
  await upsert(AGENT_MODEL_KEYS.model, model);
  await upsert(AGENT_MODEL_KEYS.baseUrl, baseUrl);
  await upsert(AGENT_MODEL_KEYS.dailyCap, String(dailyCap));
  await upsert(AGENT_MODEL_KEYS.enabled, input.enabled ? "true" : "false");
  await upsert(AGENT_MODEL_KEYS.voiceLanguage, voiceLanguage);

  if (encryptedKey) {
    await upsert(AGENT_MODEL_KEYS.keyEnc, encryptedKey);
    await upsert(AGENT_MODEL_KEYS.keyLast4, keyLast4(apiKey));
  }
}

export async function removeAgentModelKey(): Promise<void> {
  await remove(AGENT_MODEL_KEYS.keyEnc);
  await remove(AGENT_MODEL_KEYS.keyLast4);
}
