export const STRAVA_WEBHOOK_WINDOW_MS = 60_000;
export const STRAVA_WEBHOOK_MAX_EVENTS = 120;

type Bucket = { count: number; resetAt: number };

type GlobalWithStravaWebhookBuckets = typeof globalThis & {
  __planvellStravaWebhookBuckets?: Map<string, Bucket>;
};

const globalForBuckets = globalThis as GlobalWithStravaWebhookBuckets;
const buckets = globalForBuckets.__planvellStravaWebhookBuckets ?? new Map<string, Bucket>();
globalForBuckets.__planvellStravaWebhookBuckets = buckets;

export function getWebhookClientIp(headers: Headers): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded;
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "unknown";
}

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
};

/** In-memory fixed-window limiter for the unauthenticated Strava webhook POST. */
export function checkStravaWebhookRateLimit(
  ip: string,
  now: number = Date.now(),
  max: number = STRAVA_WEBHOOK_MAX_EVENTS,
  windowMs: number = STRAVA_WEBHOOK_WINDOW_MS,
): RateLimitResult {
  if (buckets.size > 5000) {
    for (const [key, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(key);
    }
  }
  const existing = buckets.get(ip);
  if (!existing || existing.resetAt > now) {
    if (!existing) {
      buckets.set(ip, { count: 1, resetAt: now + windowMs });
      return { allowed: true, remaining: Math.max(0, max - 1), retryAfterSeconds: 0 };
    }
    if (existing.count >= max) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }
    existing.count += 1;
    return { allowed: true, remaining: Math.max(0, max - existing.count), retryAfterSeconds: 0 };
  }
  buckets.set(ip, { count: 1, resetAt: now + windowMs });
  return { allowed: true, remaining: Math.max(0, max - 1), retryAfterSeconds: 0 };
}

export function resetStravaWebhookRateLimit(): void {
  buckets.clear();
}
