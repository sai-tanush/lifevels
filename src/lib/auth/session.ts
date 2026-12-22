import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "planner_session";
export const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

export type SessionPayload = { userId: string; email: string; sessionVersion: number };

function getSecretKey(): Uint8Array | null {
  const secret = process.env.SESSION_SECRET?.trim();
  if (!secret) return null;
  return new TextEncoder().encode(secret);
}

/** Signs a user session. `sub` is the system user id. */
export async function createSessionToken({
  userId,
  email,
  sessionVersion = 0,
}: {
  userId: string;
  email: string;
  sessionVersion?: number;
}): Promise<string> {
  const key = getSecretKey();
  if (!key) {
    throw new Error("SESSION_SECRET is not set. Add it to .env before signing in.");
  }
  return new SignJWT({ email, sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(`${SESSION_MAX_AGE_SECONDS}s`)
    .sign(key);
}

export async function verifySessionToken(
  token: string | null | undefined,
): Promise<SessionPayload | null> {
  const key = getSecretKey();
  if (!key || !token) return null;
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ["HS256"] });
    const userId = payload.sub?.trim();
    // Sessions from the single-user app used sub="owner" and are invalid now.
    if (!userId || userId === "owner") return null;
    const email = typeof payload.email === "string" ? payload.email : "";
    const rawSv = payload.sv;
    const sessionVersion =
      typeof rawSv === "number" && Number.isSafeInteger(rawSv) && rawSv >= 0 ? rawSv : 0;
    return { userId, email, sessionVersion };
  } catch {
    return null;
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
