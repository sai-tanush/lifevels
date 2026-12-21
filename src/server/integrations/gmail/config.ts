export const GMAIL_PROVIDER = "gmail_alerts";
export const GMAIL_SCOPE = "https://www.googleapis.com/auth/gmail.readonly";
export const GMAIL_SCOPES = [GMAIL_SCOPE];
export const DEFAULT_GMAIL_API_BASE = "https://gmail.googleapis.com";
export const DEFAULT_GMAIL_OAUTH_BASE = "https://oauth2.googleapis.com";
export const DEFAULT_GMAIL_AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
export const GMAIL_CALLBACK_PATH = "/api/integrations/gmail/callback";

function trimSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export type GmailEnv = {
  clientId: string | null;
  clientSecret: string | null;
  apiBase: string;
  oauthBase: string;
  authorizeUrl: string;
  oauthBaseOverride: string | null;
};

export function getGmailEnv(env: Record<string, string | undefined> = process.env): GmailEnv {
  const override = env.GMAIL_OAUTH_BASE?.trim().replace(/\/+$/, "") || null;
  return {
    clientId: env.GOOGLE_CLIENT_ID?.trim() || null,
    clientSecret: env.GOOGLE_CLIENT_SECRET?.trim() || null,
    apiBase: trimSlash(env.GMAIL_API_BASE?.trim() || DEFAULT_GMAIL_API_BASE),
    oauthBase: override ?? DEFAULT_GMAIL_OAUTH_BASE,
    authorizeUrl: override ? `${override}/o/oauth2/v2/auth` : DEFAULT_GMAIL_AUTH_URL,
    oauthBaseOverride: override,
  };
}

/** Feature flag: Gmail alerts stay dormant unless explicitly turned on. */
export function isGmailAlertsEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return env.GMAIL_ALERTS_ENABLED?.trim().toLowerCase() === "true";
}

/** True when the shared Google OAuth client credentials are present. */
export function isGmailConfigured(): boolean {
  const env = getGmailEnv();
  return Boolean(env.clientId && env.clientSecret);
}

export function canUseGmailAlerts(
  role: "owner" | "member" | null | undefined,
  enabled: boolean = isGmailAlertsEnabled(),
): boolean {
  return enabled && role === "owner";
}

export function resolveGmailRedirectUri(origin: string): string {
  const base = process.env.APP_URL?.trim().replace(/\/+$/, "") || origin;
  return `${base}${GMAIL_CALLBACK_PATH}`;
}
