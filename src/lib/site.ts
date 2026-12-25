type EnvSource = Record<string, string | undefined>;

export const SITE_NAME = "Lifevels";
export const SITE_TITLE = "Lifevels — your year, planned to the rupee and the rep";
export const SITE_DESCRIPTION =
  "Lifevels is a private Life OS for the year: goals, habits, a journal, finance in ₹ with bank and CAS imports, and a Hunter-style gym log that levels you up. Installable on laptop and phone.";

const FALLBACK_URL = "http://localhost:4120";

/** True only on the public deployment (APP_ENV=production). Everything else stays out of search. */
export function isProductionSite(env: EnvSource = process.env): boolean {
  return env.APP_ENV?.trim().toLowerCase() === "production";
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
