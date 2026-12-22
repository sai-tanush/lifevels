import crypto from "node:crypto";
import { and, desc, eq, isNull } from "drizzle-orm";
import { isAgentScope, type AgentScope } from "@/server/agent/registry";
import { systemDb } from "./client";
import { apiTokens, users, type ApiTokenRow, type User } from "./schema";

export const API_TOKEN_PREFIX = "pvl_";
export const API_TOKEN_BYTES = 32;
export const MAX_ACTIVE_API_TOKENS = 10;
export const API_TOKEN_EXPIRY_DAYS = [30, 90, 365] as const;
export type ApiTokenExpiryDays = (typeof API_TOKEN_EXPIRY_DAYS)[number];

export function hashApiToken(token: string): string {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashesMatch(stored: string, computed: string): boolean {
  const left = Buffer.from(stored);
  const right = Buffer.from(computed);
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function isActive(row: ApiTokenRow, now: Date): boolean {
  if (row.revokedAt) return false;
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return false;
  return true;
}

export function countActiveApiTokens(userId: string, now: Date = new Date()): number {
  return systemDb
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .all()
    .filter((row) => isActive(row, now)).length;
}

export function listApiTokens(userId: string): ApiTokenRow[] {
  return systemDb
    .select()
    .from(apiTokens)
    .where(eq(apiTokens.userId, userId))
    .orderBy(desc(apiTokens.createdAt))
    .all();
}

export function getApiToken(userId: string, id: string): ApiTokenRow | null {
  return (
    systemDb
      .select()
      .from(apiTokens)
      .where(and(eq(apiTokens.id, id), eq(apiTokens.userId, userId)))
      .get() ?? null
  );
}

export type CreateApiTokenInput = {
  userId: string;
  name: string;
  scopes: string[];
  autoApply?: boolean;
  expiresInDays?: number | null;
  now?: Date;
};

export type CreatedApiToken = {
  token: string;
  row: ApiTokenRow;
};

/**
 * Creates a token: `pvl_` + 32 random bytes base64url. Only the SHA-256 hash
 * and first 8 characters are stored; the raw token is returned once here.
 */
export function createApiToken(input: CreateApiTokenInput): CreatedApiToken {
  const now = input.now ?? new Date();
  const name = input.name.trim();
  if (!name || name.length > 60) throw new Error("Give the token a name under 60 characters.");
  const scopes = Array.from(new Set(input.scopes));
  if (scopes.length === 0) throw new Error("Choose at least one scope.");
  if (!scopes.every((scope) => isAgentScope(scope))) {
    throw new Error("One of the chosen scopes is not valid.");
  }
  const expiresInDays = input.expiresInDays ?? null;
  if (
    expiresInDays !== null &&
    !(API_TOKEN_EXPIRY_DAYS as readonly number[]).includes(expiresInDays)
  ) {
    throw new Error("Choose 30, 90 or 365 days, or never.");
  }
  const token = `${API_TOKEN_PREFIX}${crypto.randomBytes(API_TOKEN_BYTES).toString("base64url")}`;
  const tokenHash = hashApiToken(token);
  const prefix = token.slice(0, 8);
  const expiresAt =
    expiresInDays === null ? null : new Date(now.getTime() + expiresInDays * 24 * 60 * 60 * 1000);

  const row = systemDb.transaction((tx) => {
    const existing = tx.select().from(apiTokens).where(eq(apiTokens.userId, input.userId)).all();
    const active = existing.filter((item) => isActive(item, now));
    if (active.length >= MAX_ACTIVE_API_TOKENS) {
      throw new Error("You already have 10 active tokens. Revoke one before creating another.");
    }
    const id = crypto.randomUUID();
    tx.insert(apiTokens)
      .values({
        id,
        userId: input.userId,
        name,
        tokenHash,
        prefix,
        scopesJson: scopes as AgentScope[],
        autoApply: input.autoApply === true,
        createdAt: now,
        lastUsedAt: null,
        revokedAt: null,
        expiresAt,
      })
      .run();
    const created = tx.select().from(apiTokens).where(eq(apiTokens.id, id)).get();
    if (!created) throw new Error("Could not create the token.");
    return created;
  });

  return { token, row };
}

export function revokeApiToken(
  userId: string,
  id: string,
  now: Date = new Date(),
): boolean {
  const result = systemDb
    .update(apiTokens)
    .set({ revokedAt: now })
    .where(
      and(eq(apiTokens.id, id), eq(apiTokens.userId, userId), isNull(apiTokens.revokedAt)),
    )
    .run();
  return result.changes > 0;
}

export type AuthenticatedApiToken = {
  token: ApiTokenRow;
  user: User;
  scopes: string[];
};

/**
 * Looks up a bearer token by its SHA-256 hash and verifies the stored hash
 * with timingSafeEqual. Revoked, expired, unknown or disabled-user tokens
 * all return null.
 */
export function authenticateApiToken(
  rawToken: string,
  now: Date = new Date(),
): AuthenticatedApiToken | null {
  if (typeof rawToken !== "string") return null;
  const trimmed = rawToken.trim();
  if (!trimmed.startsWith(API_TOKEN_PREFIX) || trimmed.length <= 8) return null;
  const computed = hashApiToken(trimmed);
  const row = systemDb.select().from(apiTokens).where(eq(apiTokens.tokenHash, computed)).get();
  if (!row || !hashesMatch(row.tokenHash, computed)) return null;
  if (row.revokedAt) return null;
  if (row.expiresAt && row.expiresAt.getTime() <= now.getTime()) return null;
  const user = systemDb.select().from(users).where(eq(users.id, row.userId)).get();
  if (!user || user.status !== "active") return null;
  systemDb.update(apiTokens).set({ lastUsedAt: now }).where(eq(apiTokens.id, row.id)).run();
  const scopes = Array.isArray(row.scopesJson) ? row.scopesJson.filter(isAgentScope) : [];
  return { token: { ...row, lastUsedAt: now }, user, scopes };
}

export function tokenScopes(token: Pick<ApiTokenRow, "scopesJson">): string[] {
  return Array.isArray(token.scopesJson) ? token.scopesJson.filter(isAgentScope) : [];
}
