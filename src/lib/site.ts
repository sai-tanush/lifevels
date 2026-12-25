type EnvSource = Record<string, string | undefined>;

export const SITE_NAME = "Lifevels";
export const SITE_TITLE = "Lifevels — your year, planned to the rupee and the rep";
export const SITE_DESCRIPTION =
  "Lifevels is a private Life OS for the year: goals, habits, a journal, finance in ₹ with bank and CAS imports, and a Hunter-style gym log that levels you up. Installable on laptop and phone.";

const FALLBACK_URL = "http://localhost:4120";
const PRODUCTION_HOST = "lifevels.cloud";

/**
 * True only on the public deployment: APP_ENV=production on lifevels.cloud.
 * Everything else (local, staging, previews, misconfigured hosts) stays out of search.
 */
export function isProductionSite(env: EnvSource = process.env): boolean {
  if (env.APP_ENV?.trim().toLowerCase() !== "production") return false;
  const raw = env.APP_URL?.trim();
  if (!raw) return false;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return false;
    return url.hostname.toLowerCase() === PRODUCTION_HOST;
  } catch {
    return false;
  }
}

/** Public base URL without a trailing slash, from APP_URL, falling back to local dev. */
export function siteUrl(env: EnvSource = process.env): string {
  const raw = env.APP_URL?.trim();
  if (!raw) return FALLBACK_URL;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return FALLBACK_URL;
    return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
  } catch {
    return FALLBACK_URL;
  }
}
