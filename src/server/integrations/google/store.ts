import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  integrations,
  type IntegrationSettings,
  type Integration,
} from "@/server/db/schema";
import { decryptTokens, encryptTokens } from "./crypto";
import { GOOGLE_PROVIDER } from "./config";

export type GoogleTokens = {
  access_token?: string | null;
  refresh_token?: string | null;
  scope?: string;
  token_type?: string | null;
  expiry_date?: number | null;
  id_token?: string | null;
};

export type GoogleCalendarInfo = {
  id: string;
  summary: string;
  primary: boolean;
  color: string | null;
};

export type GoogleCalendarSettings = {
  selectedCalendarIds?: string[];
  availableCalendars?: GoogleCalendarInfo[];
  lastSyncAt?: string | null;
  lastSyncError?: string | null;
  accountEmail?: string | null;
};

export async function getIntegrationRow(): Promise<Integration | null> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(integrations)
    .where(eq(integrations.provider, GOOGLE_PROVIDER))
    .limit(1);
  return rows[0] ?? null;
}

export async function saveGoogleTokens(tokens: GoogleTokens): Promise<void> {
  const db = await getDb();
  const encrypted = encryptTokens(tokens);
  const existing = await getIntegrationRow();
  if (existing) {
    await db
      .update(integrations)
      .set({ tokensEncrypted: encrypted, updatedAt: new Date() })
      .where(eq(integrations.provider, GOOGLE_PROVIDER));
  } else {
    await db.insert(integrations).values({
      provider: GOOGLE_PROVIDER,
      tokensEncrypted: encrypted,
      settings: {} as GoogleCalendarSettings,
    });
  }
}

export async function loadGoogleTokens(): Promise<GoogleTokens | null> {
  const row = await getIntegrationRow();
  if (!row?.tokensEncrypted) return null;
  try {
    return decryptTokens<GoogleTokens>(row.tokensEncrypted);
  } catch (error) {
    console.error("[google] Could not decrypt stored tokens:", error);
    return null;
  }
}

export async function getGoogleSettings(): Promise<GoogleCalendarSettings> {
  const row = await getIntegrationRow();
  return (row?.settings as GoogleCalendarSettings | null) ?? {};
}

export async function updateGoogleSettings(
  patch: Partial<GoogleCalendarSettings>,
): Promise<void> {
  const db = await getDb();
  const existing = await getIntegrationRow();
  const current = (existing?.settings as GoogleCalendarSettings | null) ?? {};
  const next: GoogleCalendarSettings = { ...current, ...patch };
  const now = new Date();
  if (existing) {
    await db
      .update(integrations)
      .set({ settings: next as IntegrationSettings, updatedAt: now })
      .where(eq(integrations.provider, GOOGLE_PROVIDER));
  } else {
    await db.insert(integrations).values({
      provider: GOOGLE_PROVIDER,
      settings: next as IntegrationSettings,
    });
  }
}

export async function deleteGoogleIntegration(): Promise<void> {
  const db = await getDb();
  await db.delete(integrations).where(eq(integrations.provider, GOOGLE_PROVIDER));
}
