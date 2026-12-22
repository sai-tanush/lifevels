import { verifySessionToken, SESSION_COOKIE } from "@/lib/auth/session";
import { AUTH_RATE_LIMITS, hitAuthAttempt } from "@/server/system/auth-attempts";
import { authenticateApiToken, type AuthenticatedApiToken } from "@/server/system/api-tokens";
import { findUserById } from "@/server/system/users";
import { openUserDb, runWithUserDb } from "@/server/db/context";
import { AgentRateLimitError, AgentUnauthorizedError } from "./errors";
import { ALL_AGENT_SCOPES } from "./registry";
import { isAgentEnabled } from "@/lib/agent-enabled";

export const AGENT_REQUESTS_PER_MINUTE = 60;
export const AGENT_PROPOSALS_PER_MINUTE = 20;
export const AGENT_RATE_WINDOW_MS = 60 * 1000;

export type AgentAuth = {
  kind: "token" | "session";
  userId: string;
  scopes: string[];
  autoApply: boolean;
  tokenId: string | null;
  tokenPrefix: string | null;
};

export { isAgentEnabled };

type AgentRequestLike = {
  headers: { get(name: string): string | null };
  cookies: { get(name: string): { value: string } | undefined };
};

function bearerToken(header: string | null): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match ? match[1].trim() : null;
}

function enforceRequestLimit(key: string, now: Date): void {
  const result = hitAuthAttempt(key, AGENT_REQUESTS_PER_MINUTE, AGENT_RATE_WINDOW_MS, now);
  if (!result.allowed) throw new AgentRateLimitError(result.retryAfterMs);
}

/** Authenticates an /api/v1 request: bearer token first, otherwise the browser session cookie. */
export async function authenticateAgentRequest(
  request: AgentRequestLike,
  now: Date = new Date(),
): Promise<AgentAuth> {
  const authorization = request.headers.get("authorization");
  if (authorization) {
    const raw = bearerToken(authorization);
    if (!raw) throw new AgentUnauthorizedError("Invalid or expired API token.");
    const token = authenticateApiToken(raw, now);
    if (!token) throw new AgentUnauthorizedError("Invalid or expired API token.");
    enforceRequestLimit(`agent:token:${token.token.id}`, now);
    return tokenToAuth(token);
  }

  const sessionToken = request.cookies.get(SESSION_COOKIE)?.value;
  const session = await verifySessionToken(sessionToken);
  if (!session) throw new AgentUnauthorizedError("Sign in or provide an API token.");
  const user = findUserById(session.userId);
  if (!user || user.status !== "active" || session.sessionVersion !== user.sessionVersion) {
    throw new AgentUnauthorizedError("Sign in or provide an API token.");
  }
  enforceRequestLimit(`agent:session:${user.id}`, now);
  return {
    kind: "session",
    userId: user.id,
    scopes: [...ALL_AGENT_SCOPES],
    autoApply: false,
    tokenId: null,
    tokenPrefix: null,
  };
}

function tokenToAuth(token: AuthenticatedApiToken): AgentAuth {
  return {
    kind: "token",
    userId: token.user.id,
    scopes: token.scopes,
    autoApply: token.token.autoApply === true,
    tokenId: token.token.id,
    tokenPrefix: token.token.prefix,
  };
}

/** Per-token (or per-session) proposal rate limit: 20 proposals a minute. */
export function enforceProposalLimit(auth: AgentAuth, now: Date = new Date()): void {
  const key =
    auth.kind === "token" && auth.tokenId
      ? `agent:proposals:${auth.tokenId}`
      : `agent:proposals:user:${auth.userId}`;
  const result = hitAuthAttempt(key, AGENT_PROPOSALS_PER_MINUTE, AGENT_RATE_WINDOW_MS, now);
  if (!result.allowed) {
    throw new AgentRateLimitError(result.retryAfterMs, "Too many proposals. Try again shortly.");
  }
}

/** Runs `fn` with the authenticated user's database as the current scope. */
export async function runAsAgentUser<T>(auth: AgentAuth, fn: () => Promise<T>): Promise<T> {
  const userDb = openUserDb(auth.userId);
  return runWithUserDb(userDb, fn);
}

export { AUTH_RATE_LIMITS };
