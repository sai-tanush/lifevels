/**
 * Redaction for captured application errors. Error messages and stacks are
 * attacker- and user-controlled text, so nothing reaches the admin store until
 * it has been through here. We deliberately replace rather than mask so no
 * fragment of an email, token, amount, query string or long identifier remains.
 */

const URL_PATTERN = /\b(?:https?|wss?):\/\/[^\s<>"'`)\]]+/gi;
const RELATIVE_URL_PATTERN = /(?<![\w:])\/[A-Za-z0-9._~%:@!$&'()*+,;=/-]*\?[^\s<>"'`)\]]+/g;
const UUID_PATTERN = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;
const EMAIL_PATTERN = /[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+/g;
const JWT_PATTERN = /\beyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*\b/g;
const JWT_LIKE_PATTERN = /\b[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\.[A-Za-z0-9_-]{4,}\b/g;
const BEARER_PATTERN = /\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi;
const AUTH_ASSIGNMENT_PATTERN =
  /\b(api[_-]?key|apikey|access[_-]?token|refresh[_-]?token|auth[_-]?token|id[_-]?token|token|secret|password|passwd|pwd|authorization|cookie|session[_-]?id|x-api-key)\b(\s*[:=]\s*)(?:"[^"\n]*"|'[^'\n]*'|[^\s&,;]+)/gi;
const KNOWN_TOKEN_PATTERNS: RegExp[] = [
  /\b(?:sk|pk|rk)_(?:live|test)_[A-Za-z0-9]{8,}\b/g,
  /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{10,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{12,}\b/g,
  /\bxox[abprs]-[A-Za-z0-9-]{8,}\b/g,
  /\bAKIA[0-9A-Z]{12,}\b/g,
  /\bAIza[0-9A-Za-z_-]{20,}\b/g,
  /\b(?:glpat|npm)_[A-Za-z0-9_-]{8,}\b/g,
];
const GENERIC_TOKEN_PATTERN =
  /\b(?=[A-Za-z0-9_-]{20,}\b)(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]+\b/g;
const CURRENCY_AMOUNT_PATTERN =
  /(?:₹|Rs\.?|INR|USD|EUR|GBP|\$|€|£)\s*-?\d[\d,]*(?:\.\d+)?/gi;
const SUFFIX_CURRENCY_PATTERN = /\b\d[\d,]*(?:\.\d+)?\s?(?:INR|USD|EUR|GBP)\b/gi;
const GROUPED_AMOUNT_PATTERN = /\b\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?\b/g;
const DECIMAL_AMOUNT_PATTERN = /\b\d+\.\d{2}\b/g;
const CARD_PATTERN = /\b(?:\d{4}[ -]){3}\d{4}\b/g;
const LONG_DIGITS_PATTERN = /\b\d{6,}\b/g;

function stripUrl(raw: string): string {
  const query = raw.indexOf("?");
  const hash = raw.indexOf("#");
  const cutCandidates = [query, hash].filter((index) => index >= 0);
  const cut = cutCandidates.length > 0 ? Math.min(...cutCandidates) : -1;
  let base = cut >= 0 ? raw.slice(0, cut) : raw;
  base = base.replace(/(\/\/)([^/@\s]+)@/, "$1[redacted]@");
  if (query >= 0) return `${base}?[redacted]`;
  if (hash >= 0) return `${base}#[redacted]`;
  return base;
}

/** Redacts emails, bearer/API tokens, JWTs, long digit runs, money and URL queries. */
export function redact(text: string): string {
  let output = String(text ?? "");

  output = output.replace(URL_PATTERN, (match) => stripUrl(match));
  output = output.replace(RELATIVE_URL_PATTERN, (match) => {
    const cut = match.indexOf("?");
    return cut >= 0 ? `${match.slice(0, cut)}?[redacted]` : "[redacted]";
  });
  output = output.replace(UUID_PATTERN, "[redacted-id]");
  output = output.replace(JWT_PATTERN, "[redacted-token]");
  output = output.replace(JWT_LIKE_PATTERN, "[redacted-token]");
  output = output.replace(BEARER_PATTERN, (match) => {
    const scheme = match.slice(0, match.indexOf(" ")).trim();
    return `${scheme} [redacted-token]`;
  });
  output = output.replace(AUTH_ASSIGNMENT_PATTERN, "$1$2[redacted]");
  for (const pattern of KNOWN_TOKEN_PATTERNS) {
    output = output.replace(pattern, "[redacted-token]");
  }
  output = output.replace(EMAIL_PATTERN, "[redacted-email]");
  output = output.replace(CURRENCY_AMOUNT_PATTERN, "[redacted-amount]");
  output = output.replace(SUFFIX_CURRENCY_PATTERN, "[redacted-amount]");
  output = output.replace(GROUPED_AMOUNT_PATTERN, "[redacted-amount]");
  output = output.replace(DECIMAL_AMOUNT_PATTERN, "[redacted-amount]");
  output = output.replace(CARD_PATTERN, "[redacted-number]");
  output = output.replace(LONG_DIGITS_PATTERN, "[redacted-number]");
  output = output.replace(GENERIC_TOKEN_PATTERN, "[redacted-token]");

  return output;
}
