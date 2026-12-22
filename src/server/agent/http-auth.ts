import { verifySessionToken, SESSION_COOKIE } from "@/lib/auth/session";
import { AUTH_RATE_LIMITS, hitAuthAttempt } from "@/server/system/auth-attempts";
import { authenticateApiToken, type AuthenticatedApiToken } from "@/server/system/api-tokens";
import { findUserById } from "@/server/system/users";
import { openUserDb, runWithUserDb } from "@/server/db/context";
import { AgentForbiddenError, AgentRateLimitError, AgentUnauthorizedError } from "./errors";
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
  method?: string;
  headers: { get(name: string): string | null };
  cookies: { get(name: string): { value: string } | undefined };
  nextUrl?: { origin?: string };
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

function normalizeOrigin(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    return null;
  }
}

function allowedSessionOrigins(request: AgentRequestLike): Set<string> {
  const origins = new Set<string>();
  const fromUrl = normalizeOrigin(request.nextUrl?.origin);
  if (fromUrl) origins.add(fromUrl);
  const appUrl = normalizeOrigin(process.env.APP_URL?.trim());
  if (appUrl) origins.add(appUrl);
  const host =
    request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
    request.headers.get("host")?.split(",")[0]?.trim();
  if (host) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
      (appUrl ? new URL(appUrl).protocol.replace(/:$/, "") : "http");
    const fromHeaders = normalizeOrigin(`${proto}://${host}`);
    if (fromHeaders) origins.add(fromHeaders);
  }
  return origins;
}

/**
 * CSRF defence in depth: cookie-authenticated mutations must come from the
 * same origin (matching Origin, or Sec-Fetch-Site: same-origin when the
 * browser omits Origin). Bearer tokens are not ambient credentials and are
 * exempt.
 */
function assertSameOriginSessionMutation(request: AgentRequestLike): void {
  const method = (request.method ?? "GET").toUpperCase();
  if (method === "GET") return;
  const originHeader = request.headers.get("origin")?.trim();
  if (originHeader) {
    const origin = normalizeOrigin(originHeader);
    if (origin && allowedSessionOrigins(request).has(origin)) return;
    throw new AgentForbiddenError("Cross-site request blocked.");
  }
  const fetchSite = request.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (fetchSite === "same-origin") return;
  throw new AgentForbiddenError("Cross-site request blocked.");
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
  assertSameOriginSessionMutation(request);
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

/**
 * Authenticates an MCP request with a bearer API token only (no browser
 * session). Shares the token table, scopes, revocation and per-token rate
 * limit with /api/v1.
 */
export async function authenticateAgentBearer(
  request: AgentRequestLike,
  now: Date = new Date(),
): Promise<AgentAuth> {
  const raw = bearerToken(request.headers.get("authorization"));
  if (!raw) throw new AgentUnauthorizedError("Invalid or expired API token.");
  const token = authenticateApiToken(raw, now);
  if (!token) throw new AgentUnauthorizedError("Invalid or expired API token.");
  enforceRequestLimit(`agent:token:${token.token.id}`, now);
  return tokenToAuth(token);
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
