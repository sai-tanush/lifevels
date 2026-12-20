import { NextResponse } from "next/server";
import { isPushConfigured, sendPush } from "@/server/integrations/push";

export const runtime = "nodejs";

export async function POST() {
  if (!isPushConfigured()) {
    return NextResponse.json(
      { ok: false, skipped: true, error: "VAPID keys are not configured." },
      { status: 400 },
    );
  }
  const result = await sendPush(
    "Year Planner",
    "Notifications are working on this device.",
    "/settings/notifications",
  );
  return NextResponse.json({ ok: !result.skipped && result.sent > 0, ...result });
}
