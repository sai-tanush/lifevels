import { extractVpa } from "@/server/services/ingest/normalize";
import type { IngestedTxn } from "@/server/services/ingest/types";
import { formatInTimeZone } from "@/lib/dates";
import { parseAlertDate } from "./dates";
import { parseAmountPaise } from "./money";
import type { AlertBank, AlertEmailInput, ParsedAlert } from "./types";

const NOISE_SEGMENT_RE = /^(?:p2m|p2a|p2p|upi|ref|rrn|utr|txn|neft|imps|inb|mb)$/i;

function cleanSpace(value: string): string {
  return value.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

export function detectAlertBank(from: string, subject: string, body: string): AlertBank {
  const sender = from.toLowerCase();
  const text = `${subject}\n${body}`.toLowerCase();
  if (/hdfcbank|\bhdfc\b/.test(sender) || /\bhdfc bank\b/.test(text)) return "hdfc";
  if (/sbi\.co\.in|sbi\.card|sbi card|\bsbi\b/.test(sender) || /\bstate bank of india\b|\bsbi\b/.test(text)) {
    return "sbi";
  }
  if (/icicibank|\bicici\b/.test(sender) || /\bicici bank\b|\bicici\b/.test(text)) return "icici";
  if (/axisbank|\baxis\b/.test(sender) || /\baxis bank\b/.test(text)) return "axis";
  if (/kotak/.test(sender) || /\bkotak\b/.test(text)) return "kotak";
  return "generic";
}

/** Last 4 digits of an account or card from common masked formats. */
export function extractAccountHint(text: string): string | null {
  const masked = /\b(?:\d{2,})?[xX*]{2,}(\d{4})(?!\d)/.exec(text);
  if (masked) return masked[1];
  const ending = /\bending\s+(?:with\s+)?(?:[xX*]{2,})?(\d{4})(?!\d)/i.exec(text);
  if (ending) return ending[1];
  const labelled =
    /\b(?:a\/c|account|acct|ac\.?|card)\b[^0-9\n]{0,24}(?:\d{2,}[xX*]{2,}|[xX*]{2,})?(\d{4})(?!\d)/i.exec(
      text,
    );
  return labelled ? labelled[1] : null;
}

export function detectAlertType(text: string): "income" | "expense" | null {
  const lower = text.toLowerCase();
  const debit = /\b(?:debited|debit of|spent|withdrawn|withdrawal|paid|purchase|deducted|used for)\b/.exec(
    lower,
  );
  const credit = /\b(?:credited|credit of|received|deposited|deposit|refund|reversed|reversal|cashback)\b/.exec(
    lower,
  );
  if (debit && credit) return debit.index <= credit.index ? "expense" : "income";
  if (debit) return "expense";
  if (credit) return "income";
  return null;
}

export function extractAlertReference(text: string): string | null {
  const labelled =
    /\b(?:ref(?:erence)?(?:\s*(?:no\.?|number))?|rrn|utr|txn\s*(?:id|ref)|transaction\s*(?:id|ref)|authorization\s*code|auth\s*code)\s*[:#\-]?\s*([A-Za-z0-9]{4,32})\b/i.exec(
      text,
    );
  if (labelled) return labelled[1];
  const upi = /\bUPI\b([^\n]{0,120})/i.exec(text);
  if (upi) {
    const digits = /\b(\d{6,18})\b/.exec(upi[1]);
    if (digits) return digits[1];
  }
  return null;
}

function cleanMerchant(value: string): string | null {
  const cleaned = cleanSpace(
    value
      .replace(/^[-/:\s]+|[-/:\s]+$/g, "")
      .replace(/\s+(?:ref|rrn|txn)\b.*$/i, ""),
  );
  if (cleaned.length < 2) return null;
  if (/^[\d\s-]+$/.test(cleaned)) return null;
  return cleaned.slice(0, 80);
}

function extractMerchant(text: string, vpa: string | null): string | null {
  const upi = /\bUPI\b([^\n]{0,160})/i.exec(text);
  if (upi) {
    const chunk = upi[1];
    const before = vpa && chunk.includes(vpa) ? chunk.slice(0, chunk.indexOf(vpa)) : chunk;
    const pathLike = /[\/\-]/.test(before.trim()) && (Boolean(vpa) || /^[\s]*[\/\-]/.test(chunk));
    if (pathLike) {
      const segments = before
        .split(/[\/|\-]+/)
        .map((part) => cleanSpace(part))
        .filter((part) => part.length >= 2 && !NOISE_SEGMENT_RE.test(part) && !/^\d+$/.test(part))
        .filter((part) => !/^(?:ref|rrn|utr|txn)\b/i.test(part));
      const meaningful = segments[segments.length - 1];
      if (meaningful) return cleanMerchant(meaningful);
    }
  }
  if (vpa) {
    const local = cleanSpace(vpa.split("@")[0].replace(/[._-]+/g, " "));
    if (local) return cleanMerchant(local.toUpperCase());
  }
  const at = /\bat\s+([A-Za-z0-9][A-Za-z0-9&*._' -]{1,40}?)(?=\s+on\b|\s+using\b|[.,;\n]|$)/i.exec(
    text,
  );
  if (at) {
    const merchant = cleanMerchant(at[1]);
    if (merchant && !/^(?:your|the|a|an)\b/i.test(merchant)) return merchant;
  }
  const to =
    /\b(?:payment\s+to|paid\s+to|transfer(?:red)?\s+to|towards)\s+([A-Za-z0-9][A-Za-z0-9&*._' -]{1,40}?)(?=\s+on\b|[.,;\n]|$)/i.exec(
      text,
    );
  if (to) {
    const merchant = cleanMerchant(to[1]);
    if (merchant && !/^(?:your|the|a|an|account|card)\b/i.test(merchant)) return merchant;
  }
  return null;
}

function buildNarration(input: {
  text: string;
  vpa: string | null;
  merchant: string | null;
  accountHint: string;
  reference: string | null;
}): string {
  const upperMerchant = input.merchant?.toUpperCase().slice(0, 80) ?? null;
  if (input.vpa) {
    const name = upperMerchant ?? input.vpa.split("@")[0].toUpperCase();
    return cleanSpace(`UPI-${name}-${input.vpa}`).slice(0, 300);
  }
  if (/\bUPI\b/i.test(input.text)) {
    return cleanSpace(`UPI-${upperMerchant ?? (input.reference ? `REF ${input.reference}` : "PAYMENT")}`).slice(
      0,
      300,
    );
  }
  if (/\b(?:spent|purchase|\bpos\b|card)\b/i.test(input.text)) {
    return cleanSpace(`POS ${input.accountHint} ${upperMerchant ?? "CARD SPEND"}`).slice(0, 300);
  }
  return cleanSpace(
    `BANK ${upperMerchant ?? (input.reference ? `REF ${input.reference}` : "TRANSACTION")}`,
  ).slice(0, 300);
}

function parseCommon(input: AlertEmailInput, bank: AlertBank): ParsedAlert | null {
  const text = `${input.subject}\n${input.body}`;
  const amountPaise = parseAmountPaise(text);
  if (!amountPaise) return null;
  const type = detectAlertType(text);
  if (!type) return null;
  const accountHint = extractAccountHint(text);
  if (!accountHint) return null;
  const fallbackDate = formatInTimeZone(input.receivedAt, "Asia/Kolkata");
  const date = parseAlertDate(text, fallbackDate);
  const reference = extractAlertReference(text);
  const vpa = extractVpa(text);
  const merchant = extractMerchant(text, vpa);
  const narration = buildNarration({ text, vpa, merchant, accountHint, reference });
  const txn: IngestedTxn = {
    date,
    amountPaise,
    type,
    narration,
    accountHint,
    ...(reference ? { reference } : {}),
  };
  return { bank, txn, merchant, vpa };
}

// Each bank parser shares the common alert shape (amount, direction, last 4,
// date, merchant/VPA, reference) with bank-specific narration hints. Real bank
// formats vary, so the generic fallback catches anything simple they miss.
function parseHdfc(input: AlertEmailInput): ParsedAlert | null {
  const text = `${input.subject}\n${input.body}`;
  const isCard = /\bcredit\s+card\b|\bcard\s+(?:ending|xx)/i.test(text);
  const parsed = parseCommon(input, "hdfc");
  if (!parsed) return null;
  if (isCard && !parsed.vpa && !parsed.txn.narration.startsWith("POS ")) {
    return {
      ...parsed,
      txn: {
        ...parsed.txn,
        narration: `POS ${parsed.txn.accountHint} ${parsed.merchant ?? "CARD SPEND"}`,
      },
    };
  }
  return parsed;
}

function parseSbi(input: AlertEmailInput): ParsedAlert | null {
  return parseCommon(input, "sbi");
}

function parseIcici(input: AlertEmailInput): ParsedAlert | null {
  return parseCommon(input, "icici");
}

function parseAxis(input: AlertEmailInput): ParsedAlert | null {
  return parseCommon(input, "axis");
}

function parseKotak(input: AlertEmailInput): ParsedAlert | null {
  return parseCommon(input, "kotak");
}

function parseGeneric(input: AlertEmailInput): ParsedAlert | null {
  return parseCommon(input, "generic");
}

/** Tries the bank-specific parser, then the generic alert format. */
export function parseAlertEmail(input: AlertEmailInput): ParsedAlert | null {
  const bank = detectAlertBank(input.from, input.subject, input.body);
  const parser = {
    hdfc: parseHdfc,
    sbi: parseSbi,
    icici: parseIcici,
    axis: parseAxis,
    kotak: parseKotak,
    generic: parseGeneric,
  }[bank];
  const parsed = parser(input);
  if (parsed) return parsed;
  if (bank !== "generic") return parseGeneric(input);
  return null;
}
