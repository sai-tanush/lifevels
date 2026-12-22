type HeaderSource = { get(name: string): string | null };

/** Client IP from the first `x-forwarded-for` entry (set by the proxy), with a safe fallback. */
export function clientIpFromHeaders(headers: HeaderSource): string {
  const forwarded = headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  if (forwarded) return forwarded.slice(0, 64);
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);
  return "unknown";
}

/** Request origin from proxy headers, used only when APP_URL is not configured. */
export function requestOriginFromHeaders(headers: HeaderSource): string {
  const forwardedHost = headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const host = forwardedHost || headers.get("host")?.split(",")[0]?.trim() || "localhost:3000";
  const proto = headers.get("x-forwarded-proto")?.split(",")[0]?.trim() || "http";
  return `${proto}://${host}`;
}
