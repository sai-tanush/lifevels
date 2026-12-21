import { z } from "zod";
import { STRAVA_SCOPES, getStravaEnv, isStravaConfigured, isStravaWebhookConfigured } from "./config";
import { loadStravaTokens, saveStravaTokens, type StravaTokens } from "./store";
import { setStoredStravaSubscriptionId } from "./system-settings";
import type { StravaActivity } from "./types";

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

const rawActivitySchema = z
  .object({
    id: z.coerce.number().int().positive(),
    name: z.string().nullable().optional(),
    type: z.string().nullable().optional(),
    sport_type: z.string().nullable().optional(),
    start_date: z.string().nullable().optional(),
    start_date_local: z.string().nullable().optional(),
    elapsed_time: z.coerce.number().nullable().optional(),
    moving_time: z.coerce.number().nullable().optional(),
    distance: z.coerce.number().nullable().optional(),
    calories: z.coerce.number().nullable().optional(),
    average_heartrate: z.coerce.number().nullable().optional(),
  })
  .passthrough();

export function normalizeStravaActivity(raw: unknown): StravaActivity | null {
  const parsed = rawActivitySchema.safeParse(raw);
  if (!parsed.success) return null;
  const data = parsed.data;
  const startText = data.start_date || data.start_date_local;
  if (!startText) return null;
  const startedAt = new Date(startText);
  if (Number.isNaN(startedAt.getTime())) return null;
  const duration = Math.max(0, Math.round(data.elapsed_time ?? data.moving_time ?? 0));
  return {
    id: data.id,
    title: data.name?.trim() || "Strava workout",
    rawType: data.sport_type?.trim() || data.type?.trim() || "Workout",
    startedAt,
    durationSec: duration,
    distanceM: data.distance != null && Number.isFinite(data.distance) ? data.distance : null,
    calories: data.calories != null && Number.isFinite(data.calories) ? data.calories : null,
    avgHr:
      data.average_heartrate != null && Number.isFinite(data.average_heartrate)
        ? data.average_heartrate
        : null,
  };
}

const tokenSchema = z
  .object({
    access_token: z.string().min(1),
    refresh_token: z.string().min(1),
    expires_at: z.coerce.number(),
    scope: z.string().optional(),
    token_type: z.string().optional(),
    athlete: z
      .object({
        id: z.coerce.number().int().positive(),
        firstname: z.string().nullable().optional(),
        lastname: z.string().nullable().optional(),
        username: z.string().nullable().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export type StravaAthlete = {
  id: string;
  name: string;
};

export function buildStravaAuthUrl(state: string, redirectUri: string): string {
  const env = getStravaEnv();
  if (!env.clientId || !env.clientSecret) {
    throw new Error("Strava OAuth is not configured.");
  }
  const url = new URL(`${env.oauthBase}/oauth/authorize`);
  url.searchParams.set("client_id", env.clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("approval_prompt", "auto");
  url.searchParams.set("scope", STRAVA_SCOPES);
  url.searchParams.set("state", state);
  return url.toString();
}

async function requestToken(
  body: Record<string, string>,
  fetchImpl: FetchLike = fetch,
): Promise<{ tokens: StravaTokens; athlete: StravaAthlete | null }> {
  const env = getStravaEnv();
  if (!env.clientId || !env.clientSecret) {
    throw new Error("Strava OAuth is not configured.");
  }
  const response = await fetchImpl(`${env.oauthBase}/oauth/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: new URLSearchParams({
      client_id: env.clientId,
      client_secret: env.clientSecret,
      ...body,
    }).toString(),
    cache: "no-store",
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Strava token request failed (${response.status}): ${text.slice(0, 200)}`);
  }
  const parsed = tokenSchema.safeParse(await response.json());
  if (!parsed.success) throw new Error("Strava returned an unexpected token response.");
  const data = parsed.data;
  const tokens: StravaTokens = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at,
    ...(data.scope ? { scope: data.scope } : {}),
    ...(data.token_type ? { token_type: data.token_type } : {}),
  };
  let athlete: StravaAthlete | null = null;
  if (data.athlete) {
    const name = [data.athlete.firstname, data.athlete.lastname].filter(Boolean).join(" ").trim();
    athlete = {
      id: String(data.athlete.id),
      name: name || data.athlete.username || "Strava athlete",
    };
  }
  return { tokens, athlete };
}

export async function exchangeStravaCode(
  code: string,
  fetchImpl: FetchLike = fetch,
): Promise<{ tokens: StravaTokens; athlete: StravaAthlete | null }> {
  return requestToken({ code, grant_type: "authorization_code" }, fetchImpl);
}

export async function refreshStravaTokens(
  refreshToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<StravaTokens> {
  const { tokens } = await requestToken(
    { refresh_token: refreshToken, grant_type: "refresh_token" },
    fetchImpl,
  );
  return tokens;
}

/**
 * Loads stored Strava tokens and refreshes the access token when it is close
 * to expiry. Returns null when Strava is not connected.
 */
export async function getAuthorizedStrava(
  fetchImpl: FetchLike = fetch,
  now: number = Date.now(),
): Promise<StravaTokens | null> {
  if (!isStravaConfigured()) return null;
  const tokens = await loadStravaTokens();
  if (!tokens?.access_token) return null;
  const nowSeconds = Math.floor(now / 1000);
  if (tokens.expires_at <= nowSeconds + 60) {
    if (!tokens.refresh_token) return tokens;
    const refreshed = await refreshStravaTokens(tokens.refresh_token, fetchImpl);
    const merged: StravaTokens = {
      ...tokens,
      ...refreshed,
      refresh_token: refreshed.refresh_token || tokens.refresh_token,
    };
    await saveStravaTokens(merged);
    return merged;
  }
  return tokens;
}

async function stravaApiRequest<T>(
  path: string,
  accessToken: string,
  fetchImpl: FetchLike,
  init?: RequestInit,
): Promise<T> {
  const env = getStravaEnv();
  const response = await fetchImpl(`${env.apiBase}${path}`, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers ?? {}),
    },
    cache: "no-store",
  });
  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`Strava API error (${response.status}): ${text.slice(0, 200)}`);
  }
  return (await response.json()) as T;
}

export async function fetchStravaActivity(
  activityId: string | number,
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<StravaActivity | null> {
  const raw = await stravaApiRequest<unknown>(
    `/activities/${encodeURIComponent(String(activityId))}`,
    accessToken,
    fetchImpl,
  );
  return normalizeStravaActivity(raw);
}

/** Fetches all activities that started after `afterSeconds` (unix seconds). */
export async function fetchStravaActivitiesAfter(
  accessToken: string,
  afterSeconds: number,
  fetchImpl: FetchLike = fetch,
): Promise<StravaActivity[]> {
  const activities: StravaActivity[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const params = new URLSearchParams({
      after: String(Math.max(0, Math.floor(afterSeconds))),
      per_page: "100",
      page: String(page),
    });
    const raw = await stravaApiRequest<unknown>(
      `/athlete/activities?${params.toString()}`,
      accessToken,
      fetchImpl,
    );
    if (!Array.isArray(raw)) throw new Error("Strava returned an unexpected activities list.");
    for (const item of raw) {
      const activity = normalizeStravaActivity(item);
      if (activity) activities.push(activity);
    }
    if (raw.length < 100) break;
  }
  return activities;
}

export type StravaAccessTokenStatus = "active" | "revoked" | "unknown";

/** Confirms with Strava whether a stored access token is still valid (401 means revoked). */
export async function checkStravaAccessToken(
  accessToken: string,
  fetchImpl: FetchLike = fetch,
): Promise<StravaAccessTokenStatus> {
  const env = getStravaEnv();
  try {
    const response = await fetchImpl(`${env.apiBase}/athlete`, {
      method: "GET",
      headers: {
        Accept: "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      cache: "no-store",
    });
    if (response.status === 401) return "revoked";
    if (response.ok) return "active";
    return "unknown";
  } catch {
    return "unknown";
  }
}

function subscriptionIdFromPayload(payload: unknown): string | null {
  const item = Array.isArray(payload) ? payload[0] : payload;
  if (!item || typeof item !== "object") return null;
  const id = (item as { id?: unknown }).id;
  if (typeof id === "number" && Number.isFinite(id)) return String(id);
  if (typeof id === "string" && id.trim()) return id.trim();
  return null;
}

export type StravaSubscriptionResult = {
  ok: boolean;
  skipped: boolean;
  action: "exists" | "created" | null;
  message: string;
};

/**
 * Creates the app-wide Strava webhook subscription when none is registered.
 * Needs a public https APP_URL and STRAVA_WEBHOOK_VERIFY_TOKEN; otherwise no-ops.
 */
export async function ensureStravaSubscription(
  fetchImpl: FetchLike = fetch,
): Promise<StravaSubscriptionResult> {
  if (!isStravaWebhookConfigured()) {
    return {
      ok: false,
      skipped: true,
      action: null,
      message: "Webhooks are off: set APP_URL (https), STRAVA_WEBHOOK_VERIFY_TOKEN and Strava OAuth keys.",
    };
  }
  const env = getStravaEnv();
  const appUrl = process.env.APP_URL?.trim().replace(/\/+$/, "") ?? "";
  const authQuery = new URLSearchParams({
    client_id: env.clientId ?? "",
    client_secret: env.clientSecret ?? "",
  });
  try {
    const existing = await stravaApiRequest<unknown>(
      `/push_subscriptions?${authQuery.toString()}`,
      "",
      fetchImpl,
    );
    const existingId = subscriptionIdFromPayload(existing);
    if (existingId) setStoredStravaSubscriptionId(existingId);
    if (Array.isArray(existing) && existing.length > 0) {
      return { ok: true, skipped: false, action: "exists", message: "Webhook subscription exists." };
    }
    const response = await fetchImpl(`${env.apiBase}/push_subscriptions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_id: env.clientId,
        client_secret: env.clientSecret,
        callback_url: `${appUrl}/api/integrations/strava/webhook`,
        verify_token: env.webhookVerifyToken,
      }),
      cache: "no-store",
    });
    if (!response.ok && response.status !== 409) {
      const text = await response.text().catch(() => "");
      throw new Error(`Strava subscription failed (${response.status}): ${text.slice(0, 200)}`);
    }
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = null;
    }
    const createdId = subscriptionIdFromPayload(payload);
    if (createdId) setStoredStravaSubscriptionId(createdId);
    return { ok: true, skipped: false, action: "created", message: "Webhook subscription created." };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, skipped: false, action: null, message };
  }
}
