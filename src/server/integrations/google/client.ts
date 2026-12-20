import { google } from "googleapis";
import { GOOGLE_SCOPES, getGoogleEnv } from "./config";
import { loadGoogleTokens, saveGoogleTokens, type GoogleTokens } from "./store";

export type GoogleOAuthClient = InstanceType<typeof google.auth.OAuth2>;

export function createOAuthClient(redirectUri: string): GoogleOAuthClient {
  const env = getGoogleEnv();
  if (!env.clientId || !env.clientSecret) {
    throw new Error("Google OAuth is not configured.");
  }
  return new google.auth.OAuth2(env.clientId, env.clientSecret, redirectUri);
}

export function buildAuthUrl(client: GoogleOAuthClient, state: string): string {
  return client.generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: true,
    scope: GOOGLE_SCOPES,
    state,
  });
}

export async function exchangeCode(
  code: string,
  redirectUri: string,
): Promise<{ tokens: GoogleTokens; email: string | null }> {
  const client = createOAuthClient(redirectUri);
  const { tokens } = await client.getToken(code);
  client.setCredentials(tokens);

  let email: string | null = null;
  try {
    const oauth2 = google.oauth2({ version: "v2", auth: client });
    const { data } = await oauth2.userinfo.get();
    email = data.email ?? null;
  } catch {
    // email scope is optional for calendar sync
  }
  return { tokens: tokens as GoogleTokens, email };
}

export type AuthorizedGoogle = {
  client: GoogleOAuthClient;
  tokens: GoogleTokens;
};

/**
 * Loads stored tokens and refreshes the access token when it is close to expiry.
 * Returns null when the account is not connected. Throws when a refresh fails.
 */
export async function getAuthorizedClient(): Promise<AuthorizedGoogle | null> {
  const env = getGoogleEnv();
  if (!env.clientId || !env.clientSecret) return null;
  const tokens = await loadGoogleTokens();
  if (!tokens || (!tokens.access_token && !tokens.refresh_token)) return null;

  const client = env.redirectUri
    ? new google.auth.OAuth2(env.clientId, env.clientSecret, env.redirectUri)
    : new google.auth.OAuth2(env.clientId, env.clientSecret);
  client.setCredentials(tokens);

  if (tokens.expiry_date && tokens.expiry_date <= Date.now() + 60_000 && tokens.refresh_token) {
    const { credentials } = await client.refreshAccessToken();
    const merged: GoogleTokens = {
      ...tokens,
      ...credentials,
      refresh_token: credentials.refresh_token ?? tokens.refresh_token,
    };
    client.setCredentials(merged);
    await saveGoogleTokens(merged);
    return { client, tokens: merged };
  }

  return { client, tokens };
}
