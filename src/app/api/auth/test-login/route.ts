import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { isTestLoginEnabled } from "@/lib/auth/test-login";
import { createSessionToken, SESSION_COOKIE, SESSION_MAX_AGE_SECONDS } from "@/lib/auth/session";
import { isSecureRequest } from "@/server/integrations/google/request";
import { upsertUserOnSignIn } from "@/server/system/users";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const bodySchema = z.object({
  email: z.string().trim().email(),
  secret: z.string().min(1),
  name: z.string().trim().max(200).optional(),
  image: z.string().url().max(2048).optional(),
});

function sameValue(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

/** Test-only sign-in for the e2e isolation suite. Disabled unless explicitly configured. */
export async function POST(request: Request) {
  if (!isTestLoginEnabled()) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid sign-in request." }, { status: 400 });
  }
  const expectedSecret = process.env.E2E_TEST_LOGIN_SECRET?.trim() ?? "";
  if (!sameValue(parsed.data.secret, expectedSecret)) {
    return NextResponse.json({ error: "Invalid secret." }, { status: 401 });
  }

  const previousMode = process.env.SIGNUP_MODE;
  process.env.SIGNUP_MODE = "open";
  let result: ReturnType<typeof upsertUserOnSignIn>;
  try {
    result = upsertUserOnSignIn({
      email: parsed.data.email,
      ...(parsed.data.name !== undefined ? { name: parsed.data.name } : {}),
      ...(parsed.data.image !== undefined ? { image: parsed.data.image } : {}),
    });
  } finally {
    if (previousMode === undefined) delete process.env.SIGNUP_MODE;
    else process.env.SIGNUP_MODE = previousMode;
  }

  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.reason }, { status: 403 });
  }

  const token = await createSessionToken({
    userId: result.user.id,
    email: result.user.email,
    sessionVersion: result.user.sessionVersion,
  });
  const response = NextResponse.json(
    {
      ok: true,
      user: {
        id: result.user.id,
        email: result.user.email,
        name: result.user.name,
        image: result.user.image,
        role: result.user.role,
      },
    },
    { headers: { "Cache-Control": "no-store" } },
  );
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: process.env.COOKIE_SECURE === "true" || isSecureRequest(request),
  });
  return response;
}
