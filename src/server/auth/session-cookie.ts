import { cookies, headers } from "next/headers";
import { isHttpsAppUrl } from "@/lib/auth/secure-request";
import {
  createSessionToken,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  sessionCookieBase,
} from "@/lib/auth/session";

export async function isSecureCookieRequest(): Promise<boolean> {
  if (process.env.COOKIE_SECURE === "true") return true;
  if (isHttpsAppUrl()) return true;
  const headerList = await headers();
  const proto = headerList.get("x-forwarded-proto")?.split(",")[0]?.trim();
  return proto === "https";
}

/** Signs a session token for the user and writes the session cookie. */
export async function setSessionCookie({
  userId,
  email,
  sessionVersion = 0,
}: {
  userId: string;
  email: string;
  sessionVersion?: number;
}): Promise<void> {
  const token = await createSessionToken({ userId, email, sessionVersion });
  const cookieStore = await cookies();
  cookieStore.set(SESSION_COOKIE, token, {
    ...sessionCookieBase(),
    maxAge: SESSION_MAX_AGE_SECONDS,
    secure: await isSecureCookieRequest(),
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}
