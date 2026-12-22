import { ALERT_KEYWORDS, DEFAULT_ALERT_SENDERS } from "./defaults";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Trims, lowercases, de-duplicates and keeps only valid addresses. */
export function normalizeSenderList(values: string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of values) {
    const email = raw.trim().toLowerCase();
    if (!email || !EMAIL_RE.test(email) || seen.has(email)) continue;
    seen.add(email);
    out.push(email);
    if (out.length >= 100) break;
  }
  return out;
}

export function resolveAlertSenders(configured: string[] | null | undefined): string[] {
  if (!configured || configured.length === 0) return [...DEFAULT_ALERT_SENDERS];
  const clean = normalizeSenderList(configured);
  return clean.length > 0 ? clean : [...DEFAULT_ALERT_SENDERS];
}

/**
 * Gmail search: alert senders, transaction keywords and (when available) the
 * last sync time. Returns null when there are no senders to check.
 */
export function buildAlertSearchQuery(input: {
  senders: string[];
  lastSyncAt?: string | null;
  now?: Date;
}): string | null {
  const senders = normalizeSenderList(input.senders);
  if (senders.length === 0) return null;
  const fromClause = senders.map((sender) => `from:${sender}`).join(" OR ");
  const keywordClause = `(${ALERT_KEYWORDS.join(" OR ")})`;
  const now = input.now ?? new Date();
  let sinceMs = now.getTime() - 24 * 60 * 60 * 1000;
  if (input.lastSyncAt) {
    const parsed = new Date(input.lastSyncAt).getTime();
    if (Number.isFinite(parsed)) sinceMs = parsed - 1000;
  }
  const after = Math.max(0, Math.floor(sinceMs / 1000));
  return `(${fromClause}) ${keywordClause} after:${after}`;
}
