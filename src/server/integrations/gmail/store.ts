import { eq } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import {
  integrations,
  type Integration,
  type IntegrationSettings,
} from "@/server/db/schema";
import { decryptTokens, encryptTokens } from "@/server/integrations/google/crypto";
import { GMAIL_PROVIDER } from "./config";

export type GmailTokens = {
  access_token?: string | null;
  refresh_token?: string | null;
  /** Epoch milliseconds when the access token expires. */
  expiry_date?: number | null;
  scope?: string;
  token_type?: string | null;
};

export type GmailAlertSettings = {
  senders?: string[];
  autoAcceptSenders?: string[];
  lastSyncAt?: string | null;
  lastSyncError?: string | null;
  accountEmail?: string | null;
  needsReconnect?: boolean;
};

export async function getGmailIntegrationRow(): Promise<Integration | null> {
  const db = await getDb();
  const rows = await db
    .select()
    .from(integrations)
    .where(eq(integrations.provider, GMAIL_PROVIDER))
    .limit(1);
  return rows[0] ?? null;
}

export async function saveGmailTokens(tokens: GmailTokens): Promise<void> {
  const db = await getDb();
  const encrypted = encryptTokens(tokens);
  const existing = await getGmailIntegrationRow();
  if (existing) {
    await db
      .update(integrations)
      .set({ tokensEncrypted: encrypted, updatedAt: new Date() })
      .where(eq(integrations.provider, GMAIL_PROVIDER));
  } else {
    await db.insert(integrations).values({
      provider: GMAIL_PROVIDER,
      tokensEncrypted: encrypted,
      settings: {} as GmailAlertSettings,
    });
  }
}

export async function loadGmailTokens(): Promise<GmailTokens | null> {
  const row = await getGmailIntegrationRow();
  if (!row?.tokensEncrypted) return null;
  try {
    return decryptTokens<GmailTokens>(row.tokensEncrypted);
  } catch (error) {
    console.error("[gmail] Could not decrypt stored tokens:", error);
    return null;
  }
}

export async function getGmailSettings(): Promise<GmailAlertSettings> {
  const row = await getGmailIntegrationRow();
  return (row?.settings as GmailAlertSettings | null) ?? {};
}

export async function updateGmailSettings(patch: Partial<GmailAlertSettings>): Promise<void> {
  const db = await getDb();
  const existing = await getGmailIntegrationRow();
  const current = (existing?.settings as GmailAlertSettings | null) ?? {};
  const next: GmailAlertSettings = { ...current, ...patch };
  const now = new Date();
  if (existing) {
    await db
      .update(integrations)
      .set({ settings: next as IntegrationSettings, updatedAt: now })
      .where(eq(integrations.provider, GMAIL_PROVIDER));
  } else {
    await db.insert(integrations).values({
      provider: GMAIL_PROVIDER,
      settings: next as IntegrationSettings,
    });
  }
}

/** Clears the tokens and marks the integration as needing a reconnect. */
export async function markGmailRevoked(message: string): Promise<void> {
  const db = await getDb();
  const existing = await getGmailIntegrationRow();
  const current = (existing?.settings as GmailAlertSettings | null) ?? {};
  const next: GmailAlertSettings = {
    ...current,
    needsReconnect: true,
    lastSyncError: message.slice(0, 500),
  };
  if (existing) {
    await db
      .update(integrations)
      .set({
        tokensEncrypted: null,
        settings: next as IntegrationSettings,
        updatedAt: new Date(),
      })
      .where(eq(integrations.provider, GMAIL_PROVIDER));
  } else {
    await db.insert(integrations).values({
      provider: GMAIL_PROVIDER,
      settings: next as IntegrationSettings,
    });
  }
}

export async function deleteGmailIntegration(): Promise<void> {
  const db = await getDb();
  await db.delete(integrations).where(eq(integrations.provider, GMAIL_PROVIDER));
}
