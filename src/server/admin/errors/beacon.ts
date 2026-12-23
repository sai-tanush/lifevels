import { z } from "zod";
import { SESSION_COOKIE, verifySessionToken } from "@/lib/auth/session";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { hitAuthAttempt } from "@/server/system/auth-attempts";
import { findUserById } from "@/server/system/users";
import { recordError } from "./record";

export const ERROR_BEACON_MAX_BYTES = 4096;

export const ERROR_BEACON_RATE_LIMITS = {
  ip: { limit: 30, windowMs: 60_000 },
  user: { limit: 20, windowMs: 60_000 },
} as const;

const BOT_UA_PATTERN =
  /bot|crawler|spider|crawling|slurp|bingpreview|facebookexternalhit|twitterbot|linkedinbot|applebot|semrush|ahrefs|yandex|duckduckbot|baiduspider|google-inspectiontool/i;

export function isBotUserAgent(userAgent: string | null | undefined): boolean {
  return BOT_UA_PATTERN.test((userAgent ?? "").trim());
}

const beaconSchema = z.object({
  name: z.string().trim().max(200).optional(),
  message: z.string().trim().min(1).max(2000),
  stack: z.string().max(8000).optional(),
  route: z.string().max(400).optional(),
});

export type ErrorBeaconPayload = z.infer<typeof beaconSchema>;

export type ReadLimitedBodyResult =
  | { ok: true; text: string }
  | { ok: false; reason: "too_large" | "unreadable" };

/** Reads a request body while enforcing a hard UTF-8 byte ceiling. */
export async function readBodyWithCap(
  request: Request,
  maxBytes: number = ERROR_BEACON_MAX_BYTES,
): Promise<ReadLimitedBodyResult> {
  const declared = request.headers.get("content-length");
  if (declared) {
    const size = Number(declared);
    if (Number.isFinite(size) && size > maxBytes) return { ok: false, reason: "too_large" };
  }
  try {
    if (!request.body) {
      const text = await request.text();
      if (Buffer.byteLength(text, "utf8") > maxBytes) return { ok: false, reason: "too_large" };
      return { ok: true, text };
    }
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try {
          await reader.cancel();
        } catch {
          // already closed
        }
        return { ok: false, reason: "too_large" };
      }
      chunks.push(value);
    }
    const buffer = Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
    return { ok: true, text: buffer.toString("utf8") };
  } catch {
    return { ok: false, reason: "unreadable" };
  }
}

function readCookie(request: Request, name: string): string | null {
  const raw = request.headers.get("cookie");
  if (!raw) return null;
  for (const part of raw.split(";")) {
    const separator = part.indexOf("=");
    if (separator <= 0) continue;
    if (part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return part.slice(separator + 1).trim();
      }
    }
  }
  return null;
}

/** Optional attribution from an existing session cookie; no cookie is required. */
export async function beaconUserId(request: Request): Promise<string | null> {
  const token = readCookie(request, SESSION_COOKIE);
  if (!token) return null;
  const session = await verifySessionToken(token);
  if (!session) return null;
  const user = findUserById(session.userId);
  if (!user || user.status !== "active" || user.sessionVersion !== session.sessionVersion) {
    return null;
  }
  return user.id;
}

function jsonResponse(body: unknown, status: number, extraHeaders: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders,
    },
  });
}

function noContent(): Response {
  return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
}

/**
 * Public client-error beacon handler: bot requests are ignored, bodies are
 * capped at 4 KB, requests are rate limited per IP + signed-in user, and the
 * payload goes through the same redaction as server errors. No cookie needed.
 */
export async function handleErrorBeacon(request: Request): Promise<Response> {
  const userAgent = request.headers.get("user-agent");
  if (isBotUserAgent(userAgent)) return noContent();

  const ip = clientIpFromHeaders(request.headers);
  const now = new Date();
  const ipLimit = hitAuthAttempt(
    `error-beacon:ip:${ip}`,
    ERROR_BEACON_RATE_LIMITS.ip.limit,
    ERROR_BEACON_RATE_LIMITS.ip.windowMs,
    now,
  );
  if (!ipLimit.allowed) {
    return jsonResponse(
      { ok: false, error: "Too many error reports." },
      429,
      { "Retry-After": String(Math.max(1, Math.ceil(ipLimit.retryAfterMs / 1000))) },
    );
  }

  const userId = await beaconUserId(request);
  if (userId) {
    const userLimit = hitAuthAttempt(
      `error-beacon:user:${userId}`,
      ERROR_BEACON_RATE_LIMITS.user.limit,
      ERROR_BEACON_RATE_LIMITS.user.windowMs,
      now,
    );
    if (!userLimit.allowed) {
      return jsonResponse(
        { ok: false, error: "Too many error reports." },
        429,
        { "Retry-After": String(Math.max(1, Math.ceil(userLimit.retryAfterMs / 1000))) },
      );
    }
  }

  const body = await readBodyWithCap(request);
  if (!body.ok) {
    if (body.reason === "too_large") {
      return jsonResponse({ ok: false, error: "Report is too large." }, 413);
    }
    return jsonResponse({ ok: false, error: "Could not read report." }, 400);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(body.text || "");
  } catch {
    return jsonResponse({ ok: false, error: "Invalid JSON." }, 400);
  }

  const parsed = beaconSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return jsonResponse({ ok: false, error: "Invalid error report." }, 400);
  }

  recordError({
    source: "client",
    error: {
      name: parsed.data.name?.trim() || "Error",
      message: parsed.data.message,
      stack: parsed.data.stack ?? "",
    },
    userId,
    route: parsed.data.route ?? null,
    now,
  });
  return jsonResponse({ ok: true }, 202);
}
