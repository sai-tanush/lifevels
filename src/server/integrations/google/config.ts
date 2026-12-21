export const GOOGLE_PROVIDER = "google_calendar";

export const GOOGLE_SCOPES = [
  "https://www.googleapis.com/auth/calendar",
  "openid",
  "email",
];

export type GoogleEnv = {
  clientId: string | null;
  clientSecret: string | null;
  redirectUri: string | null;
};

export function getGoogleEnv(): GoogleEnv {
  return {
    clientId: process.env.GOOGLE_CLIENT_ID?.trim() || null,
    clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() || null,
    redirectUri: process.env.GOOGLE_REDIRECT_URI?.trim() || null,
  };
}

/** True when the OAuth client credentials are present. Redirect URI may fall back to the request origin. */
export function isGoogleConfigured(): boolean {
  const env = getGoogleEnv();
  return Boolean(env.clientId && env.clientSecret);
}

export function resolveRedirectUri(origin: string): string {
  const env = getGoogleEnv();
  const base = process.env.APP_URL?.trim().replace(/\/+$/, "") || origin;
  return env.redirectUri ?? `${base}/api/integrations/google/callback`;
}
