import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "planner_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function getSecretKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

/** Signs the owner session. `email` is recorded when the owner signed in with Google. */
export async function createSessionToken(email?: string): Promise<string> {
  const key = getSecretKey();
  if (!key) {
    throw new Error("SESSION_SECRET is not set. Add it to .env before signing in.");
  }
  return new SignJWT(email ? { role: "owner", email } : { role: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("owner")
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(key);
}

export async function verifySessionToken(token: string | null | undefined): Promise<boolean> {
  const key = getSecretKey();
  if (!key || !token) return false;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    return payload.sub === "owner";
  } catch {
    return false;
  }
}

/** Base cookie attributes shared by middleware, login and logout. */
export function sessionCookieBase() {
  return {
    name: SESSION_COOKIE,
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
  };
}
