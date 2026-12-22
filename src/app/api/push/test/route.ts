import { NextResponse } from "next/server";
import { UnauthorizedError } from "@/server/db/context";
import { isPushConfigured, sendPush } from "@/server/integrations/push";

export const runtime = "nodejs";

export async function POST() {
  if (!isPushConfigured()) {
    return NextResponse.json(
      { ok: false, skipped: true, error: "VAPID keys are not configured." },
      { status: 400 },
    );
  }
  try {
    const result = await sendPush(
      "Planvell",
      "Notifications are working on this device.",
      "/settings/notifications",
    );
    return NextResponse.json({ ok: !result.skipped && result.sent > 0, ...result });
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
    }
    throw error;
  }
}
