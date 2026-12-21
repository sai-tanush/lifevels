import { NextResponse } from "next/server";
import { UnauthorizedError } from "@/server/db/context";
import {
  createOAuthClient,
  exchangeCode,
  fetchGoogleCalendarList,
  isGoogleConfigured,
  resolveRedirectUri,
  saveGoogleTokens,
  syncGoogleCalendar,
  updateGoogleSettings,
} from "@/server/integrations/google";
import { getRequestOrigin } from "@/server/integrations/google/request";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STATE_COOKIE = "g_oauth_state";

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

  if (!isGoogleConfigured()) {
    return redirectToSettings(origin, { error: "not_configured" });
  }

  const oauthError = url.searchParams.get("error");
  if (oauthError) {
    return redirectToSettings(origin, {
      error: oauthError === "access_denied" ? "denied" : "oauth",
    });
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const storedState = readCookie(request, STATE_COOKIE);
  if (!code) {
    return redirectToSettings(origin, { error: "missing_code" });
  }
  if (!state || !storedState || state !== storedState) {
    return redirectToSettings(origin, { error: "state" });
  }

  try {
    const redirectUri = resolveRedirectUri(origin);
    const { tokens, email } = await exchangeCode(code, redirectUri);
    await saveGoogleTokens(tokens);

    const client = createOAuthClient(redirectUri);
    client.setCredentials(tokens);
    let calendars: Awaited<ReturnType<typeof fetchGoogleCalendarList>> = [];
    try {
      calendars = await fetchGoogleCalendarList(client);
    } catch (error) {
      console.error("[google] Could not list calendars after connect:", error);
    }
    const primaryIds = calendars.filter((item) => item.primary).map((item) => item.id);
    const selectedCalendarIds =
      primaryIds.length > 0 ? primaryIds : calendars.slice(0, 1).map((item) => item.id);

    await updateGoogleSettings({
      accountEmail: email,
      availableCalendars: calendars,
      selectedCalendarIds,
      lastSyncError: null,
    });

    await syncGoogleCalendar().catch(() => undefined);
    return redirectToSettings(origin, { connected: "1" });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ error: "Not signed in." }, { status: 401 });
    }
    console.error("[google] OAuth callback failed:", error);
    return redirectToSettings(origin, { error: "exchange_failed" });
  }
}
