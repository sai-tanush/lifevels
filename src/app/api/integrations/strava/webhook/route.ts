import { NextResponse } from "next/server";
import {
  checkStravaWebhookRateLimit,
  getStravaEnv,
  getWebhookClientIp,
  handleStravaWebhookEvent,
  parseStravaWebhookEvent,
  verifyWebhookChallenge,
} from "@/server/integrations/strava";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const challenge = verifyWebhookChallenge({
    mode: url.searchParams.get("hub.mode"),
    token: url.searchParams.get("hub.verify_token"),
    challenge: url.searchParams.get("hub.challenge"),
    expectedToken: getStravaEnv().webhookVerifyToken,
  });
  if (!challenge) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json({ "hub.challenge": challenge });
}

export async function POST(request: Request) {
  const ip = getWebhookClientIp(request.headers);
  const limit = checkStravaWebhookRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const event = parseStravaWebhookEvent(body);
  if (!event) {
    return NextResponse.json({ error: "Invalid event." }, { status: 400 });
  }
  try {
    const result = await handleStravaWebhookEvent(event);
    if (!result.ok) {
      console.error("[strava] Webhook event failed:", result.message);
      return NextResponse.json(
        { ok: false, handled: false, action: result.action },
        { status: 500 },
      );
    }
    return NextResponse.json({ ok: true, handled: result.handled, action: result.action });
  } catch (error) {
    console.error("[strava] Webhook handler failed:", error);
    return NextResponse.json({ error: "Webhook failed." }, { status: 500 });
  }
}
