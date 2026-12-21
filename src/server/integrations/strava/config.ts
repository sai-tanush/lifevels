export const STRAVA_PROVIDER = "strava";
export const STRAVA_SCOPES = "read,activity:read_all";
export const STRAVA_DEFAULT_API_BASE = "https://www.strava.com/api/v3";
export const STRAVA_DEFAULT_OAUTH_BASE = "https://www.strava.com";

export type StravaEnv = {
  clientId: string | null;
  clientSecret: string | null;
  webhookVerifyToken: string | null;
  apiBase: string;
  oauthBase: string;
};

function trimSlash(value: string): string {
  return value.replace(/\/+$/, "");
}

export function getStravaEnv(): StravaEnv {
  return {
    clientId: process.env.STRAVA_CLIENT_ID?.trim() || null,
    clientSecret: process.env.STRAVA_CLIENT_SECRET?.trim() || null,
    webhookVerifyToken: process.env.STRAVA_WEBHOOK_VERIFY_TOKEN?.trim() || null,
    apiBase: trimSlash(process.env.STRAVA_API_BASE?.trim() || STRAVA_DEFAULT_API_BASE),
    oauthBase: trimSlash(process.env.STRAVA_OAUTH_BASE?.trim() || STRAVA_DEFAULT_OAUTH_BASE),
  };
}

/** True when the OAuth client credentials are present. Redirect URI may fall back to the request origin. */
export function isStravaConfigured(): boolean {
  const env = getStravaEnv();
  return Boolean(env.clientId && env.clientSecret);
}

/** True when webhooks can be registered: a public https APP_URL and a verify token. */
export function isStravaWebhookConfigured(): boolean {
  const env = getStravaEnv();
  const appUrl = process.env.APP_URL?.trim() ?? "";
  return Boolean(env.clientId && env.clientSecret && env.webhookVerifyToken && /^https:\/\//i.test(appUrl));
}

export function resolveStravaRedirectUri(origin: string): string {
  const base = process.env.APP_URL?.trim().replace(/\/+$/, "") || origin;
  return `${base}/api/integrations/strava/callback`;
}
