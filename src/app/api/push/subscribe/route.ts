import { NextResponse } from "next/server";
import { z } from "zod";
import { UnauthorizedError } from "@/server/db/context";
import {
  removePushSubscription,
  savePushSubscription,
} from "@/server/integrations/push";

export const runtime = "nodejs";

const subscribeSchema = z.object({
  endpoint: z.string().url().max(2048),
  keys: z.object({
    p256dh: z.string().min(1).max(512),
    auth: z.string().min(1).max(512),
  }),
  previousEndpoint: z.string().url().max(2048).optional(),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = subscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid subscription." }, { status: 400 });
  }
  const userAgent = request.headers.get("user-agent");
  try {
    await savePushSubscription({
      endpoint: parsed.data.endpoint,
      keys: parsed.data.keys,
      userAgent,
    });
    if (
      parsed.data.previousEndpoint &&
      parsed.data.previousEndpoint !== parsed.data.endpoint
    ) {
      await removePushSubscription(parsed.data.previousEndpoint);
    }
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
    }
    throw error;
  }
  return NextResponse.json({ ok: true });
}

const unsubscribeSchema = z.object({
  endpoint: z.string().min(1).max(2048),
});

export async function DELETE(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = unsubscribeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ ok: false, error: "Invalid endpoint." }, { status: 400 });
  }
  try {
    await removePushSubscription(parsed.data.endpoint);
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401 });
    }
    throw error;
  }
  return NextResponse.json({ ok: true });
}
