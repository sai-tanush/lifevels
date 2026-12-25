import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { isSecureCookieRequest } from "@/server/auth/session-cookie";

export const ADMIN_REAUTH_COOKIE = "lifevels_admin_reauth";
export const ADMIN_REAUTH_TTL_MS = 10 * 60 * 1000;
export const ADMIN_REAUTH_MAX_AGE_SECONDS = 10 * 60;

function getSecretKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

export function recentAuthCookieBase(secure: boolean) {
  return {
    name: ADMIN_REAUTH_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    maxAge: ADMIN_REAUTH_MAX_AGE_SECONDS,
    secure,
  };
}

/** Signs a 10-minute recent-auth proof bound to one user id. */
export async function signRecentAuthToken(
  userId: string,
  now: number = Date.now(),
): Promise<string | null> {
  const key = getSecretKey();
  if (!key || !userId) return null;
  return new SignJWT({ purpose: "admin_reauth" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt(Math.floor(now / 1000))
    .setExpirationTime(Math.floor((now + ADMIN_REAUTH_TTL_MS) / 1000))
    .sign(key);
}

export async function verifyRecentAuthToken(
  token: string | null | undefined,
  userId: string,
  now: number = Date.now(),
): Promise<boolean> {
  const key = getSecretKey();
  if (!key || !token || !userId) return false;
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["HS256"],
      currentDate: new Date(now),
    });
    return payload.purpose === "admin_reauth" && payload.sub === userId;
  } catch {
    return false;
  }
}

/** True only when the request carries a valid recent-auth cookie for this user. */
export async function requireRecentAuth(
  userId: string,
  now: number = Date.now(),
): Promise<boolean> {
  if (!userId) return false;
  try {
    const store = await cookies();
    const token = store.get(ADMIN_REAUTH_COOKIE)?.value;
    return await verifyRecentAuthToken(token, userId, now);
  } catch {
    return false;
  }
}

/** Sets the signed recent-auth cookie for the signed-in owner (server action). */
export async function setRecentAuthCookie(
  userId: string,
  now: number = Date.now(),
): Promise<boolean> {
  const token = await signRecentAuthToken(userId, now);
  if (!token) return false;
  const store = await cookies();
  let secure = process.env.COOKIE_SECURE === "true";
  try {
    secure = await isSecureCookieRequest();
  } catch {
    // outside a request scope; fall back to COOKIE_SECURE
  }
  store.set({ ...recentAuthCookieBase(secure), value: token });
  return true;
}

export async function clearRecentAuthCookie(): Promise<void> {
  try {
    const store = await cookies();
    store.delete(ADMIN_REAUTH_COOKIE);
  } catch {
    // outside a request scope
  }
}
