export type NarrationChannel = "upi" | "pos" | "neft" | "imps" | "atm" | "cash" | "mandate" | "other";

export type ParsedNarration = {
  channel: NarrationChannel;
  merchant: string | null;
  vpa: string | null;
  reference: string | null;
  text: string;
};

const VPA_RE = /[A-Za-z0-9][A-Za-z0-9._]*@[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*/;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/i;
const REFERENCE_PREFIX_RE = /^(?:REF|RRN|UTR|TXN|UPI|NEFT|IMPS)[-:]*/i;
const LONG_DIGITS_RE = /^\d{6,}$/;

function cleanSpace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeNarrationText(narration: string): string {
  return cleanSpace(narration.replace(/\u00a0/g, " ")).toLowerCase();
}

export function extractVpa(narration: string): string | null {
  const match = VPA_RE.exec(narration);
  return match ? match[0] : null;
}

function cleanMerchant(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = cleanSpace(
    raw
      .replace(/^[-/:\s]+|[-/:\s]+$/g, "")
      .replace(/\s+(?:REF|RRN|TXN)[-:]*\s*\w+$/i, ""),
  );
  if (!value) return null;
  if (value.length < 2) return null;
  return value;
}

function looksLikeNoiseSegment(segment: string): boolean {
  const value = segment.trim();
  if (!value) return true;
  if (IFSC_RE.test(value)) return true;
  if (LONG_DIGITS_RE.test(value)) return true;
  if (REFERENCE_PREFIX_RE.test(value)) return true;
  if (/^(?:CR|DR|P2M|P2A|P2P|NEFT|IMPS|UPI|INB|MB|SI)$/i.test(value)) return true;
  return false;
}

function extractTrailingReference(segments: string[]): string | null {
  for (let i = segments.length - 1; i >= 0; i -= 1) {
    const segment = segments[i];
    const stripped = segment.replace(REFERENCE_PREFIX_RE, "");
    if (stripped && stripped !== segment && /^[A-Za-z0-9]{4,}$/.test(stripped)) return stripped;
    if (/^[A-Za-z0-9]{8,}$/.test(segment)) return segment;
  }
  return null;
}

function parseUpi(narration: string): Omit<ParsedNarration, "channel"> {
  const vpa = extractVpa(narration);
  const segments = narration
    .replace(/^UPI\b[-/:\s]*/i, "")
    .split(/[-/]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  let merchant: string | null = null;
  if (segments.length > 0) {
    const vpaIndex = vpa ? segments.findIndex((part) => part === vpa) : -1;
    const before = vpaIndex >= 0 ? segments.slice(0, vpaIndex) : segments;
    const meaningful = before.filter((part) => !looksLikeNoiseSegment(part) && !part.includes("@"));
    if (meaningful.length > 0) {
      merchant = cleanMerchant(meaningful[0]);
    }
    if (!merchant && vpa) {
      const local = vpa.split("@")[0];
      merchant = cleanMerchant(local);
    }
    if (!merchant) {
      merchant = cleanMerchant(meaningful.slice(0, 3).join(" "));
    }
  }
  if (!merchant && vpa) merchant = cleanMerchant(vpa.split("@")[0]);
  return {
    merchant,
    vpa,
    reference: extractTrailingReference(segments),
    text: cleanSpace(narration),
  };
}

function parsePos(narration: string): Omit<ParsedNarration, "channel"> {
  const rest = narration.replace(/^POS\b[-/:\s]*/i, "");
  const withoutCard = rest.replace(/^\d{4,6}\s+/, "");
  const merchant = cleanMerchant(withoutCard.replace(/\s+(?:REF|RRN|TXN)[-:]*\s*\w+$/i, ""));
  return {
    merchant,
    vpa: null,
    reference: extractTrailingReference(rest.split(/\s+/)),
    text: cleanSpace(narration),
  };
}

function parseBankTransfer(prefix: "NEFT" | "IMPS", narration: string) {
  const segments = narration
    .replace(new RegExp(`^${prefix}\\b[-/:\\s]*`, "i"), "")
    .split(/[-/|]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const meaningful = segments.filter((part) => !looksLikeNoiseSegment(part));
  const merchant = cleanMerchant(meaningful.join(" "));
  return {
    merchant,
    vpa: extractVpa(narration),
    reference: extractTrailingReference(segments),
    text: cleanSpace(narration),
  };
}

function detectChannel(narration: string): NarrationChannel {
  const upper = narration.trim().toUpperCase();
  if (/^UPI\b/.test(upper)) return "upi";
  if (/^POS\b/.test(upper)) return "pos";
  if (/^NEFT\b/.test(upper)) return "neft";
  if (/^IMPS\b/.test(upper)) return "imps";
  if (/^ATM\b/.test(upper)) return "atm";
  if (/^(?:CASH|CSH)\b/.test(upper)) return "cash";
  if (/^(?:MANDATE|ACH|ECS|NACH)\b/.test(upper)) return "mandate";
  return "other";
}

export function parseNarration(narration: string): ParsedNarration {
  const text = cleanSpace(narration.replace(/\u00a0/g, " "));
  const channel = detectChannel(text);
  if (channel === "upi") return { channel, ...parseUpi(text) };
  if (channel === "pos") return { channel, ...parsePos(text) };
  if (channel === "neft") return { channel, ...parseBankTransfer("NEFT", text) };
  if (channel === "imps") return { channel, ...parseBankTransfer("IMPS", text) };
  const vpa = extractVpa(text);
  const upper = text.toUpperCase();
  const merchant =
    channel === "atm"
      ? "ATM WITHDRAWAL"
      : channel === "cash" && /\b(?:withdraw|wdl)\b/i.test(text)
        ? "CASH WITHDRAWAL"
        : cleanMerchant(
            text
              .replace(/^(?:TO|FROM|BY|INB|MB|SI|INT|INTEREST|SALARY|CREDIT|DEBIT|TRANSFER)\b[-/:\s]*/i, "")
              .replace(/\s+/g, " "),
          );
  return {
    channel,
    merchant: upper ? merchant : null,
    vpa,
    reference: extractTrailingReference(text.split(/[-/\s]+/)),
    text,
  };
}

export function extractMerchant(narration: string): string | null {
  const parsed = parseNarration(narration);
  return parsed.merchant;
}
