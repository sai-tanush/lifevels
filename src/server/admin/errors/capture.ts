import { recordError, type ErrorSource, type RecordErrorResult } from "./record";

export type CaptureServerErrorContext = {
  source?: ErrorSource;
  route?: string | null;
  userId?: string | null;
  now?: Date;
};

function isControlFlowError(error: unknown): boolean {
  if (error && typeof error === "object") {
    const candidate = error as { digest?: unknown; message?: unknown; code?: unknown };
    const digest = typeof candidate.digest === "string" ? candidate.digest : "";
    const message = typeof candidate.message === "string" ? candidate.message : "";
    if (
      digest.startsWith("NEXT_REDIRECT") ||
      digest.startsWith("NEXT_NOT_FOUND") ||
      digest.startsWith("NEXT_HTTP_ERROR_FALLBACK")
    ) {
      return true;
    }
    if (/^NEXT_(?:REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(message)) return true;
    if (candidate.code === "NEXT_NOT_FOUND") return true;
    return false;
  }
  return /NEXT_(?:REDIRECT|NOT_FOUND|HTTP_ERROR_FALLBACK)/.test(String(error ?? ""));
}

/** Records one server error safely; Next redirects/not-founds are ignored. */
export function captureServerError(
  error: unknown,
  context: CaptureServerErrorContext = {},
): RecordErrorResult | null {
  try {
    if (isControlFlowError(error)) return null;
    return recordError({
      source: context.source ?? "route",
      error,
      userId: context.userId,
      route: context.route,
      now: context.now,
    });
  } catch {
    return null;
  }
}

export function sourceForRouteType(routeType: string | undefined): ErrorSource {
  return routeType === "action" ? "server_action" : "route";
}

function headerValue(
  headers: Record<string, string | string[] | undefined> | undefined,
  name: string,
): string | null {
  if (!headers) return null;
  const value = headers[name] ?? headers[name.toLowerCase()];
  if (Array.isArray(value)) return value[0]?.trim() || null;
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

/**
 * Hook for Next's instrumentation `onRequestError`: route handlers and RSC
 * renders are grouped as `route`, server actions as `server_action`.
 */
export function captureRequestError(
  error: unknown,
  request: {
    path?: string;
    headers?: Record<string, string | string[] | undefined>;
  },
  context: { routeType?: string; routePath?: string } = {},
): RecordErrorResult | null {
  return captureServerError(error, {
    source: sourceForRouteType(context.routeType),
    route: context.routePath || request.path || "",
    userId: headerValue(request.headers, "x-planvell-user"),
  });
}
