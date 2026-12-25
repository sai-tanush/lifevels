import type { User } from "./schema";

type CachedUser = { user: User | null; expiresAt: number };

const USER_LOOKUP_TTL_MS = 30_000;

type GlobalWithUserCache = typeof globalThis & {
  __lifevelsUserLookupCache?: Map<string, CachedUser>;
};

const globalForCache = globalThis as GlobalWithUserCache;
const cache = globalForCache.__lifevelsUserLookupCache ?? new Map<string, CachedUser>();
globalForCache.__lifevelsUserLookupCache = cache;

export function getCachedUser(userId: string): { hit: boolean; user: User | null } {
  const entry = cache.get(userId);
  if (!entry) return { hit: false, user: null };
  if (entry.expiresAt <= Date.now()) {
    cache.delete(userId);
    return { hit: false, user: null };
  }
  return { hit: true, user: entry.user };
}

export function setCachedUser(userId: string, user: User | null): void {
  cache.set(userId, { user, expiresAt: Date.now() + USER_LOOKUP_TTL_MS });
}

export function clearUserCache(userId?: string): void {
  if (userId) cache.delete(userId);
  else cache.clear();
}
