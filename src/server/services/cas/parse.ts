import { isValidISODate } from "@/lib/dates";
import type { CasScheme, CasStatement, CasTransaction, CasTransactionType } from "./types";

const MONTHS: Record<string, number> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  sept: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const DATE_TOKEN =
  "(?:\\d{4}-\\d{1,2}-\\d{1,2}|\\d{1,2}[-/][A-Za-z]{3,9}[-/]\\d{2,4}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{2,4})";

const START_DATE_RE = new RegExp(`^(${DATE_TOKEN})\\b`, "i");
const ANY_DATE_RE = new RegExp(DATE_TOKEN, "i");
const NUMERIC_TOKEN_RE = /^(?:\(?-?(?:₹|Rs\.?)?[\d,]+(?:\.\d+)?\)?|--?|[-–])$/i;
const NUMBER_RE = /(?:Rs\.?|₹|INR)?\s*([\d,]+(?:\.\d+)?)/i;

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDate(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  return isValidISODate(iso) ? iso : null;
}

/** Parses the date styles used on CAS statements (DD-MMM-YYYY, DD/MM/YYYY, YYYY-MM-DD). */
export function parseCasDate(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;

  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (match) return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));

  match = /^(\d{1,2})[-/\s]([A-Za-z]{3,9})[-/\s](\d{2,4})$/.exec(value);
  if (match) {
    const month = MONTHS[match[2].slice(0, 4).toLowerCase()] ?? MONTHS[match[2].slice(0, 3).toLowerCase()];
    if (!month) return null;
    let year = Number(match[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    return isoDate(year, month, Number(match[1]));
  }

  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(value);
  if (match) {
    let year = Number(match[3]);
    if (year < 100) year += year >= 70 ? 1900 : 2000;
    const first = Number(match[1]);
    const second = Number(match[2]);
    // Indian statements use DD/MM/YYYY; accept MM/DD only when the day can't be a month.
    const day = first;
    const month = second;
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) return isoDate(year, month, day);
    if (first >= 1 && first <= 12 && second >= 1 && second <= 31) return isoDate(year, first, second);
    return null;
  }
  return null;
}

function parseNumber(raw: string): number | null {
  let value = raw.trim();
  if (!value || value === "-" || value === "--" || value === "–") return null;
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1);
  }
  value = value.replace(/(?:₹|rs\.?|inr)/gi, "").replace(/[,\s]/g, "");
  if (value.startsWith("-")) {
    negative = true;
    value = value.slice(1);
  } else if (value.startsWith("+")) {
    value = value.slice(1);
  }
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  return negative ? -number : number;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function normalizeFolio(raw: string): string {
  return normalizeWhitespace(raw).replace(/\s*\/\s*/g, "/");
}

function normalizeKeyName(value: string): string {
  return normalizeWhitespace(value).toLowerCase();
}

function looksLikeAmc(line: string): boolean {
  if (line.length > 100) return false;
  return /\b(?:mutual\s+fund|asset\s+management(?:\s+company)?(?:\s+limited)?)$/i.test(line);
}

function looksLikeSchemeName(line: string): boolean {
  if (line.length > 180) return false;
  if (looksLikeAmc(line)) return false;
  if (/^(?:investor|email|mobile|phone|pan|kyc|branch|address|nominee|bank|ifsc|folio|date|transaction|scheme\s+code|isin|amfi|nav|closing|opening|market\s+value|value|total|registrar|rta)\b/i.test(line)) {
    return false;
  }
  if (/\b(?:subject\s+to|market\s+risks|disclaimer|computer\s+generated|terms\s+and|privacy)\b/i.test(line)) {
    return false;
  }
  if (!/\b(?:fund|scheme)\b/i.test(line)) return false;
  if (/\b(?:plan|growth|dividend|idcw|direct|regular|elss|etf|liquid|equity|debt|hybrid|index|scheme)\b/i.test(line)) {
    return true;
  }
  return /[-–—]/.test(line);
}

function classifyTransaction(description: string): CasTransactionType | null {
  const text = description.toLowerCase().replace(/\s+/g, " ");
  if (/dividend\s+reinvest|\bbonus\b/.test(text)) return "other";
  if (
    /\bswitch\s*[- ]?\s*out\b|lateral\s+shift\s+out|\bstp\s*out\b|\bswp\b|redemption|redeem|repurchase|withdrawal/.test(
      text,
    )
  ) {
    return /\bswitch|lateral|\bstp\b/.test(text) ? "switch_out" : "redemption";
  }
  if (/\bswitch\s*[- ]?\s*in\b|lateral\s+shift\s+in|\bstp\s*in\b/.test(text)) return "switch_in";
  if (/\bsip\b|systematic\s+invest/.test(text)) return "sip";
  if (/purchase|subscription|allotment|investment/.test(text)) return "purchase";
  return null;
}

function extractStatementDate(line: string): string | null {
  const fromTo = new RegExp(`\\bfrom\\s+(${DATE_TOKEN})\\s+to\\s+(${DATE_TOKEN})`, "i").exec(line);
  if (fromTo) return parseCasDate(fromTo[2]);
  if (!/\b(?:statement\s+date|as\s+on|as\s+at|up\s+to)\b/i.test(line)) return null;
  const match = new RegExp(
    `\\b(?:statement\\s+date|as\\s+on|as\\s+at|up\\s+to)\\b\\s*[:\\-]?\\s*(${DATE_TOKEN})`,
    "i",
  ).exec(line);
  return match ? parseCasDate(match[1]) : null;
}

/** Reads the first labelled number (and optional date) after `label`. */
function extractLabeledValue(
  line: string,
  label: RegExp,
): { number: number | null; date: string | null } | null {
  const match = label.exec(line);
  if (!match) return null;
  let rest = line.slice(match.index + match[0].length);
  let date: string | null = null;
  const dateMatch = ANY_DATE_RE.exec(rest);
  if (dateMatch) {
    date = parseCasDate(dateMatch[0]);
    rest = rest.replace(dateMatch[0], " ");
  }
  rest = rest.replace(/^\s*(?:as\s+on|as\s+at|on|dated|date|is|of|[:=\-])+/i, " ");
  const numberMatch = NUMBER_RE.exec(rest);
  const number = numberMatch ? parseNumber(numberMatch[1]) : null;
  return { number, date };
}

function isSummaryLine(line: string): boolean {
  return /\b(?:opening\s+(?:unit\s+)?balance|closing\s+(?:unit\s+)?(?:balance|units?)|balance\s+units?|nav)\b|market\s+value/i.test(
    line,
  );
}

const IGNORED_LINE_PATTERNS: RegExp[] = [
  /^(?:consolidated\s+)?account\s+statement\b/i,
  /^statement\s+(?:date|period)\b/i,
  /^from\s+\d{1,2}/i,
  /^period\b/i,
  /^(?:investor|email|e-mail|mobile|phone|contact|address|pan|kyc|branch|nominee|joint|mode\s+of\s+holding|occupation|date\s+of\s+birth|dob|bank|ifsc|registered|registrar|rta|cams|kfintech|kfin\s+technologies|computer\s+age)\b/i,
  /^(?:this\s+is\s+a\s+computer\s+generated|disclaimer|mutual\s+fund\s+investments\s+are\s+subject|subject\s+to\s+market)/i,
  /^page\s+\d+(?:\s+of\s+\d+)?$/i,
  /^(?:date\b.*\btransaction|transaction\b.*\bdate|date\b.*\bamount\b.*\bunits|scheme\s+name\b)/i,
  /^unit\s+balance$/i,
];

function parseTransactionLine(line: string): CasTransaction | null {
  const dateMatch = START_DATE_RE.exec(line);
  if (!dateMatch) return null;
  const date = parseCasDate(dateMatch[1]);
  if (!date) return null;

  const rest = line.slice(dateMatch[0].length).trim();
  const tokens = rest.split(/\s+/);
  const trailing: string[] = [];
  while (tokens.length > 0 && NUMERIC_TOKEN_RE.test(tokens[tokens.length - 1])) {
    trailing.unshift(tokens.pop()!);
  }
  if (trailing.length < 2) return null;
  const description = tokens.join(" ").trim();
  if (!description) return null;

  const type = classifyTransaction(description);
  if (!type) return null;

  const slice =
    trailing.length >= 4
      ? trailing.slice(-4)
      : trailing.length === 3
        ? trailing
        : trailing.length === 2
          ? trailing
          : [];
  if (slice.length < 2) return null;
  const amountRaw = parseNumber(slice[0]);
  const unitsRaw = parseNumber(slice[1]);
  const navRaw = slice.length >= 3 ? parseNumber(slice[2]) : null;
  if (unitsRaw == null) return null;

  return {
    type,
    description,
    date,
    amountPaise: amountRaw != null ? Math.round(Math.abs(amountRaw) * 100) : 0,
    units: Math.abs(unitsRaw),
    nav: navRaw != null ? Math.abs(navRaw) : null,
  };
}

function extractFolio(line: string): string | null {
  if (!/^folio\b/i.test(line)) return null;
  const match = /^folio\s*(?:no\.?|number|#)?\s*[:\-]?\s*(.+)$/i.exec(line);
  if (!match) return null;
  const raw = match[1].split(/\s{2,}|\bPAN\b|\bKYC\b|\bEmail\b|\bMobile\b/i)[0].trim();
  if (!raw) return null;
  return normalizeFolio(raw);
}

/**
 * Parses the text extracted from a CAMS or KFintech detailed CAS PDF.
 * Tolerant by design: unknown lines are skipped and counted, and both
 * separate and combined summary lines are understood.
 */
export function parseCas(text: string): CasStatement {
  const lines = text.replace(/\r/g, "\n").split("\n");
  const schemes: CasScheme[] = [];
  let statementDate: string | null = null;
  let unreadableLines = 0;

  let currentAmc: string | null = null;
  let currentFolio: string | null = null;
  let currentScheme: CasScheme | null = null;
  let pendingSchemeName: string | null = null;

  function flushScheme() {
    if (!currentScheme) return;
    const scheme = currentScheme;
    currentScheme = null;
    const hasData =
      scheme.isin != null ||
      scheme.amfiCode != null ||
      scheme.nav != null ||
      scheme.valuePaise != null ||
      scheme.units > 0 ||
      scheme.transactions.length > 0;
    if (hasData) schemes.push(scheme);
  }

  function startScheme(name: string) {
    flushScheme();
    currentScheme = {
      folio: currentFolio,
      amc: currentAmc,
      name: normalizeWhitespace(name),
      isin: null,
      amfiCode: null,
      units: 0,
      nav: null,
      valuePaise: null,
      valuationDate: null,
      transactions: [],
    };
    pendingSchemeName = null;
  }

  function ensureScheme(): CasScheme {
    if (currentScheme) return currentScheme;
    startScheme(pendingSchemeName ?? "Unnamed scheme");
    return currentScheme!;
  }

  function applySummaryLine(line: string): boolean {
    let handled = false;
    if (/\bopening\s+(?:unit\s+)?balance\b/i.test(line)) {
      handled = true;
    }

    const closing = extractLabeledValue(
      line,
      /\b(?:closing\s+(?:unit\s+)?(?:balance|units?)|balance\s+units?)\b/i,
    );
    if (closing) {
      if (closing.number != null) {
        ensureScheme().units = Math.abs(closing.number);
      }
      if (closing.date) ensureScheme().valuationDate = closing.date;
      handled = true;
    }

    if (/\bnav\b/i.test(line)) {
      const nav = extractLabeledValue(line, /\bNAV\b/i);
      if (nav && nav.number != null) {
        const scheme = ensureScheme();
        scheme.nav = Math.abs(nav.number);
        if (nav.date) scheme.valuationDate = nav.date;
        handled = true;
      }
    }

    const valueLabel =
      /\b(?:market\s+value|current\s+value|total\s+value|valuation(?:\s+value)?|value\b(?!\s+date))/i;
    if (valueLabel.test(line)) {
      const value = extractLabeledValue(line, valueLabel);
      if (value && value.number != null) {
        const scheme = ensureScheme();
        scheme.valuePaise = Math.round(Math.abs(value.number) * 100);
        if (value.date && !scheme.valuationDate) scheme.valuationDate = value.date;
        handled = true;
      }
    }
    return handled;
  }

  for (const rawLine of lines) {
    const line = normalizeWhitespace(rawLine);
    if (!line) continue;

    const startsWithDate = START_DATE_RE.test(line);
    if (startsWithDate && !isSummaryLine(line)) {
      const transaction = parseTransactionLine(line);
      if (transaction) {
        ensureScheme().transactions.push(transaction);
      } else {
        unreadableLines += 1;
      }
      continue;
    }

    const foundStatementDate = extractStatementDate(line);
    if (foundStatementDate && !statementDate) statementDate = foundStatementDate;

    if (/\bISIN\b/i.test(line)) {
      const isinIndex = line.search(/\bISIN\b/i);
      let prefix = line
        .slice(0, isinIndex)
        .replace(/^\s*scheme(?:\s+name)?\s*[:\-]?\s*/i, "")
        .trim();
      prefix = prefix.replace(/[:\-]+$/, "").trim();
      const activeScheme = currentScheme as CasScheme | null;
      if (
        prefix &&
        (looksLikeSchemeName(prefix) || /\bfund\b/i.test(prefix)) &&
        (!activeScheme || normalizeKeyName(activeScheme.name) !== normalizeKeyName(prefix))
      ) {
        startScheme(prefix);
      }
      const scheme = ensureScheme();
      const isinMatch = /\bISIN\b\s*[:\-]?\s*([A-Z]{2}[A-Z0-9]{9,10})\b/i.exec(line);
      if (isinMatch) scheme.isin = isinMatch[1].toUpperCase();
      const amfiMatch =
        /\b(?:AMFI(?:\s*(?:code|scheme\s*code))?|Scheme\s*Code)\b\s*[:\-]?\s*(\d{4,8})\b/i.exec(line);
      if (amfiMatch) scheme.amfiCode = amfiMatch[1];
      continue;
    }

    const amfiLine = /^(?:AMFI(?:\s*(?:code|scheme\s*code))?|Scheme\s*Code)\b\s*[:\-]?\s*(\d{4,8})\b/i.exec(
      line,
    );
    if (amfiLine) {
      ensureScheme().amfiCode = amfiLine[1];
      continue;
    }

    const folio = extractFolio(line);
    if (folio) {
      if (currentFolio !== folio) {
        flushScheme();
        currentFolio = folio;
      }
      continue;
    }

    if (looksLikeAmc(line)) {
      const amc = line;
      const activeScheme = currentScheme as CasScheme | null;
      if (activeScheme && currentAmc && activeScheme.amc !== amc) flushScheme();
      currentAmc = amc;
      continue;
    }

    const schemePrefix = /^scheme(?:\s+name)?\s*[:\-]\s*(.+)$/i.exec(line);
    if (schemePrefix) {
      startScheme(schemePrefix[1]);
      continue;
    }

    if (looksLikeSchemeName(line)) {
      startScheme(line);
      continue;
    }

    if (isSummaryLine(line) || /\b(?:market\s+value|current\s+value|total\s+value|valuation|value\s*:)/i.test(line)) {
      if (applySummaryLine(line)) continue;
    }

    if (IGNORED_LINE_PATTERNS.some((pattern) => pattern.test(line))) continue;

    if (/\b(?:fund|scheme)\b/i.test(line) && line.length <= 180) {
      pendingSchemeName = line;
      continue;
    }

    unreadableLines += 1;
  }

  flushScheme();

  for (const scheme of schemes) {
    if (!scheme.valuationDate && statementDate) scheme.valuationDate = statementDate;
  }

  return { statementDate, schemes, unreadableLines };
}
