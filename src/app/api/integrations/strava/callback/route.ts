import { NextResponse } from "next/server";
import { getCurrentUserId } from "@/server/db/context";
import { getRequestOrigin } from "@/server/integrations/google/request";
import {
  ensureStravaSubscription,
  exchangeStravaCode,
  isStravaConfigured,
  saveExternalIdentity,
  saveStravaTokens,
  syncStrava,
  updateStravaSettings,
  STRAVA_PROVIDER,
} from "@/server/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "s_oauth_state";

function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) return decodeURIComponent(rest.join("="));
  }
  return null;
}

function redirectToSettings(origin: string, params: Record<string, string>) {
  const url = new URL("/settings/integrations", origin);
  for (const [key, value] of Object.entries(params)) {
    url.searchParams.set(key, value);
  }
  const response = NextResponse.redirect(url);
  response.cookies.set(STATE_COOKIE, "", { path: "/", maxAge: 0 });
  return response;
}

export async function GET(request: Request) {
  const origin = getRequestOrigin(request);
  const url = new URL(request.url);

  if (!isStravaConfigured()) {
    return redirectToSettings(origin, { error: "strava_not_configured" });
  }

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectToSettings(origin, {
      error: oauthError === "access_denied" ? "strava_denied" : "strava_oauth",
    });
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = readCookie(request, STATE_COOKIE);
  if (!code) {
    return redirectToSettings(origin, { error: "strava_missing_code" });
  }
  if (!state || !storedState || state !== storedState) {
    return redirectToSettings(origin, { error: "strava_state" });
  }

  try {
    const { tokens, athlete } = await exchangeStravaCode(code);
    await saveStravaTokens(tokens);
    const athleteId = athlete?.id ?? null;
    const athleteName = athlete?.name ?? null;
    await updateStravaSettings({
      athleteId,
      athleteName,
      lastSyncError: null,
    });
    if (athleteId) {
      let userId: string | null = null;
      try {
        userId = await getCurrentUserId();
      } catch {
        userId = null;
      }
      if (userId) {
        saveExternalIdentity({ provider: STRAVA_PROVIDER, externalId: athleteId, userId });
      }
    }
    await ensureStravaSubscription().catch((error) => {
      console.error("[strava] Could not ensure webhook subscription:", error);
    });
    await syncStrava({ initial: true }).catch((error) => {
      console.error("[strava] Initial import failed:", error);
    });
    return redirectToSettings(origin, { success: "strava_connected" });
  } catch (error) {
    console.error("[strava] OAuth callback failed:", error);
    return redirectToSettings(origin, { error: "strava_exchange_failed" });
  }
}
