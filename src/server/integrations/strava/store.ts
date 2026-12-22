import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  integrations,
  type Integration,
  type IntegrationSettings,
} from "@/server/db/schema";
import { decryptTokens, encryptTokens } from "@/server/integrations/google/crypto";
import { STRAVA_PROVIDER } from "./config";

export type StravaTokens = {
  access_token: string;
  refresh_token: string;
  /** Unix seconds when the access token expires. */
  expires_at: number;
  scope?: string;
  token_type?: string;
};

export type StravaSettings = {
  athleteId?: string | null;
  athleteName?: string | null;
  /** ISO timestamp of the last successful sync. */
  lastSyncAt?: string | null;
  lastSyncError?: string | null;
};

export async function getStravaIntegrationRow(): Promise<Integration | null> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(integrations)
    .where(eq(integrations.provider, STRAVA_PROVIDER))
    .limit(1);
  return rows[0] ?? null;
}

export async function saveStravaTokens(tokens: StravaTokens): Promise<void> {
  const db = await getDb();
  const encrypted = encryptTokens(tokens);
  const existing = await getStravaIntegrationRow();
  if (existing) {
    await db
      .update(integrations)
      .set({ tokensEncrypted: encrypted, updatedAt: new Date() })
      .where(eq(integrations.provider, STRAVA_PROVIDER));
  } else {
    await db.insert(integrations).values({
      provider: STRAVA_PROVIDER,
      tokensEncrypted: encrypted,
      settings: {} as StravaSettings,
    });
  }
}

export async function loadStravaTokens(): Promise<StravaTokens | null> {
  const row = await getStravaIntegrationRow();
  if (!row?.tokensEncrypted) return null;
  try {
    return decryptTokens<StravaTokens>(row.tokensEncrypted);
  } catch (error) {
    console.error("[strava] Could not decrypt stored tokens:", error);
    return null;
  }
}

export async function getStravaSettings(): Promise<StravaSettings> {
  const row = await getStravaIntegrationRow();
  return (row?.settings as StravaSettings | null) ?? {};
}

export async function updateStravaSettings(patch: Partial<StravaSettings>): Promise<void> {
  const db = await getDb();
  const existing = await getStravaIntegrationRow();
  const current = (existing?.settings as StravaSettings | null) ?? {};
  const next: StravaSettings = { ...current, ...patch };
  const now = new Date();
  if (existing) {
    await db
      .update(integrations)
      .set({ settings: next as IntegrationSettings, updatedAt: now })
      .where(eq(integrations.provider, STRAVA_PROVIDER));
  } else {
    await db.insert(integrations).values({
      provider: STRAVA_PROVIDER,
      settings: next as IntegrationSettings,
    });
  }
}

export async function deleteStravaIntegration(): Promise<void> {
  const db = await getDb();
  await db.delete(integrations).where(eq(integrations.provider, STRAVA_PROVIDER));
}
