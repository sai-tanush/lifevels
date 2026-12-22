import type { IngestedTxn } from "@/server/services/ingest/types";
import { parseStatementDate, STATEMENT_DATE_TOKEN } from "./dates";
import { amountTypeHint, isNilAmount, looksLikeAmountToken, parseAmountPaise } from "./money";
import { BANK_NAMES, type BankId, type BankStatement } from "./types";

type AmountLayout = "dcb" | "ab" | "a";

type ParsedAmountLine = {
  amountPaise: number;
  type: "income" | "expense";
  balancePaise: number | null;
  narration: string;
};

const ROW_START_RE = new RegExp(`^(?:(\\d{1,4})\\s+)?(${STATEMENT_DATE_TOKEN})\\b(.*)$`, "i");

const PERIOD_RE = new RegExp(
  `(?:statement\\s+(?:period|from)|period|from)\\s*[:\\-]?\\s*(${STATEMENT_DATE_TOKEN})\\s*(?:to|till|through|[-–])\\s*[:\\-]?\\s*(${STATEMENT_DATE_TOKEN})`,
  "i",
);

const PERIOD_ONLY_RE = new RegExp(
  `^\\s*(?:${STATEMENT_DATE_TOKEN})\\s*(?:to|till|through|[-–])\\s*(?:${STATEMENT_DATE_TOKEN})\\s*$`,
  "i",
);

const IGNORE_PATTERNS: RegExp[] = [
  /^\s*page\b/i,
  /^\s*continued\b/i,
  /\bcomputer[- ]generated\b/i,
  /^this\s+is\s+a\s+computer/i,
  /^end\s+of\s+statement/i,
  /^generated\s+on\b/i,
  /^disclaimer\b/i,
  /^subject\s+to\b/i,
  /^registered\s+office\b/i,
  /^customer\s+care\b/i,
];

const SUMMARY_PATTERNS: RegExp[] = [
  /^(?:opening|closing)\s+balance\b/i,
  /^balance\s+(?:b\/f|c\/f|brought|carried)\b/i,
  /^(?:total|grand\s+total|summary)\b/i,
  /^statement\s+(?:summary|period|from)\b/i,
  /^account\s+(?:statement|summary)\b/i,
  /^period\s*[:]/i,
];

function cleanLine(line: string): string {
  return line.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}

function detectBank(text: string, hint?: string): BankId {
  const hintValue = hint?.trim().toLowerCase();
  if (hintValue) {
    for (const bank of Object.keys(BANK_NAMES) as BankId[]) {
      if (bank === hintValue || BANK_NAMES[bank].toLowerCase() === hintValue) return bank;
    }
    if (/hdfc/.test(hintValue)) return "hdfc";
    if (/\bsbi\b|state bank/.test(hintValue)) return "sbi";
    if (/icici/.test(hintValue)) return "icici";
    if (/axis/.test(hintValue)) return "axis";
    if (/kotak/.test(hintValue)) return "kotak";
  }
  const head = text.slice(0, 6000).toUpperCase();
  if (/HDFC\s+BANK/.test(head)) return "hdfc";
  if (/STATE\s+BANK\s+OF\s+INDIA/.test(head)) return "sbi";
  if (/ICICI\s+BANK/.test(head)) return "icici";
  if (/AXIS\s+BANK/.test(head)) return "axis";
  if (/KOTAK\s+MAHINDRA/.test(head)) return "kotak";
  return "generic";
}

function detectLayout(bank: BankId, lines: string[]): AmountLayout {
  if (bank !== "generic") return "dcb";
  for (const line of lines) {
    if (/withdrawal/i.test(line) && /deposit/i.test(line)) return "dcb";
    if (/debit/i.test(line) && /credit/i.test(line)) return "dcb";
    if (/\bamount\b/i.test(line) && /balance/i.test(line)) return "ab";
    if (/\bamount\b/i.test(line)) return "a";
  }
  return "dcb";
}

function isPeriodLine(line: string): boolean {
  if (PERIOD_ONLY_RE.test(line)) return true;
  return PERIOD_RE.test(line) && !/\d{1,2}[-/]\d{1,2}[-/]\d{2,4}\s+\S+\s+[\d,]+\.\d{2}/.test(line);
}

function isTableHeaderLine(line: string): boolean {
  if (/\d{1,2}[-/]\d{1,2}[-/]\d{2,4}/.test(line)) return false;
  const lower = line.toLowerCase();
  const hasDate = /\b(?:date|dt)\b/.test(lower);
  const hasColumnWord =
    /(narration|particular|description|remarks|transaction|withdrawal|deposit|debit|credit|balance|amount)/.test(
      lower,
    );
  return hasDate && hasColumnWord;
}

function isIgnoredLine(line: string): boolean {
  return IGNORE_PATTERNS.some((pattern) => pattern.test(line));
}

function isSummaryLine(line: string): boolean {
  return SUMMARY_PATTERNS.some((pattern) => pattern.test(line));
}

function parseAbParts(
  amountToken: string,
  balanceToken: string,
  narration: string,
  prevBalance: number | null,
): ParsedAmountLine | null {
  if (isNilAmount(amountToken)) return null;
  const parsedAmount = parseAmountPaise(amountToken);
  if (parsedAmount === null || parsedAmount === 0) return null;
  const balancePaise = isNilAmount(balanceToken) ? null : parseAmountPaise(balanceToken);
  if (!isNilAmount(balanceToken) && balancePaise === null) return null;
  const amountPaise = Math.abs(parsedAmount);
  let type: "income" | "expense" | null = amountTypeHint(amountToken);
  if (!type && parsedAmount < 0) type = "expense";
  if (!type && balancePaise != null && prevBalance != null) {
    if (prevBalance - amountPaise === balancePaise) type = "expense";
    else if (prevBalance + amountPaise === balancePaise) type = "income";
  }
  if (!type) type = "expense";
  return { amountPaise, type, balancePaise, narration };
}

function parseAbTokens(tokens: string[], prevBalance: number | null): ParsedAmountLine | null {
  const end = tokens.length;
  if (end < 2) return null;
  if (!looksLikeAmountToken(tokens[end - 1]) || !looksLikeAmountToken(tokens[end - 2])) return null;
  return parseAbParts(
    tokens[end - 2],
    tokens[end - 1],
    tokens.slice(0, end - 2).join(" ").trim(),
    prevBalance,
  );
}

function parseAmountLine(
  line: string,
  layout: AmountLayout,
  prevBalance: number | null,
): ParsedAmountLine | null {
  const tokens = line.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return null;
  const end = tokens.length;

  if (layout === "dcb" || layout === "ab") {
    if (
      layout === "dcb" &&
      end >= 3 &&
      looksLikeAmountToken(tokens[end - 1]) &&
      looksLikeAmountToken(tokens[end - 2]) &&
      looksLikeAmountToken(tokens[end - 3])
    ) {
      const debitToken = tokens[end - 3];
      const creditToken = tokens[end - 2];
      const balanceToken = tokens[end - 1];
      const debitNil = isNilAmount(debitToken);
      const creditNil = isNilAmount(creditToken);
      const balanceNil = isNilAmount(balanceToken);
      const debit = debitNil ? 0 : parseAmountPaise(debitToken);
      const credit = creditNil ? 0 : parseAmountPaise(creditToken);
      const balancePaise = balanceNil ? null : parseAmountPaise(balanceToken);
      if (
        debit === null ||
        credit === null ||
        (!balanceNil && balancePaise === null)
      ) {
        return null;
      }
      const debitAbs = Math.abs(debit);
      const creditAbs = Math.abs(credit);
      if ((debitAbs > 0 && creditAbs > 0) || (debitAbs <= 0 && creditAbs <= 0)) return null;
      const type = debitAbs > 0 ? "expense" : "income";
      return {
        amountPaise: debitAbs > 0 ? debitAbs : creditAbs,
        type,
        balancePaise,
        narration: tokens.slice(0, end - 3).join(" ").trim(),
      };
    }

    if (
      end >= 3 &&
      /^(?:cr|dr)\.?$/i.test(tokens[end - 2]) &&
      looksLikeAmountToken(tokens[end - 3]) &&
      looksLikeAmountToken(tokens[end - 1])
    ) {
      const parsed = parseAbParts(
        `${tokens[end - 3]} ${tokens[end - 2]}`,
        tokens[end - 1],
        tokens.slice(0, end - 3).join(" ").trim(),
        prevBalance,
      );
      if (parsed) return parsed;
    }

    if (
      end >= 2 &&
      looksLikeAmountToken(tokens[end - 1]) &&
      looksLikeAmountToken(tokens[end - 2])
    ) {
      const parsed = parseAbTokens(tokens, prevBalance);
      if (parsed) return parsed;
    }
    if (layout === "ab") return null;
  }

  if (layout === "a" && end >= 1 && looksLikeAmountToken(tokens[end - 1])) {
    const amountToken = tokens[end - 1];
    if (isNilAmount(amountToken)) return null;
    const parsed = parseAmountPaise(amountToken);
    if (parsed === null || parsed === 0) return null;
    let type = amountTypeHint(amountToken);
    if (!type) type = parsed < 0 ? "expense" : "expense";
    return {
      amountPaise: Math.abs(parsed),
      type,
      balancePaise: null,
      narration: tokens.slice(0, end - 1).join(" ").trim(),
    };
  }
  return null;
}

function cleanNarration(raw: string): string {
  let value = raw.replace(/\s+/g, " ").trim();
  value = value.replace(new RegExp(`^${STATEMENT_DATE_TOKEN}\\s+`), "");
  value = value.replace(new RegExp(`\\s+${STATEMENT_DATE_TOKEN}$`), "");
  value = value.replace(/\s+\d{8,}$/, "");
  return value.trim();
}

function parseBlock(
  lines: string[],
  layout: AmountLayout,
  prevBalance: number | null,
): ParsedAmountLine | null {
  const candidates = lines.map((line) => cleanLine(line)).filter(Boolean);
  for (let i = candidates.length - 1; i >= 0; i -= 1) {
    const parsed = parseAmountLine(candidates[i], layout, prevBalance);
    if (!parsed) continue;
    const before = candidates.slice(0, i);
    const narration = cleanNarration([...before, parsed.narration].filter(Boolean).join(" "));
    return { ...parsed, narration: narration || "Bank transaction" };
  }
  return null;
}

function extractAccountTail(lines: string[]): string | undefined {
  const patterns: RegExp[] = [
    /(?:account\s*(?:no\.?|number|num|#)|a\/c\s*(?:no\.?|number)?)\s*[:\-]?\s*([Xx*\d][Xx*\d\/-]*)/i,
    /\b(?:account|a\/c)\s*[:\-]\s*([Xx*\d][Xx*\d\/-]*)/i,
    /\b(?:ending|ends)\s+(?:with\s+)?(\d{4})\b/i,
    /\b[Xx*]{2,}(\d{4})\b/,
  ];
  for (const line of lines) {
    for (const pattern of patterns) {
      const match = pattern.exec(line);
      if (!match) continue;
      const digits = match[1].replace(/\D/g, "");
      if (digits.length >= 4) return digits.slice(-4);
    }
  }
  return undefined;
}

function extractPeriod(lines: string[]): { from: string | null; to: string | null } {
  for (const line of lines) {
    const match = PERIOD_RE.exec(line);
    if (!match) continue;
    const from = parseStatementDate(match[1]);
    const to = parseStatementDate(match[2]);
    if (from || to) return { from, to };
  }
  return { from: null, to: null };
}

function extractBalance(lines: string[], label: RegExp): number | undefined {
  for (const line of lines) {
    const match = label.exec(line);
    if (!match) continue;
    const value = parseAmountPaise(match[1]);
    if (value !== null) return value;
  }
  return undefined;
}

export function parseStatement(text: string, bankHint?: string): BankStatement {
  const lines = text
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((line) => cleanLine(line));
  const nonEmpty = lines.filter(Boolean);
  const bank = detectBank(text, bankHint);
  const layout = detectLayout(bank, nonEmpty);
  const accountTail = extractAccountTail(nonEmpty);
  const period = extractPeriod(nonEmpty);
  let openingPaise = extractBalance(nonEmpty, /opening\s+balance[^0-9-]*(-?[\d,]+(?:\.\d{1,2})?)/i);
  const explicitClosing = extractBalance(
    nonEmpty,
    /closing\s+balance[^0-9-]*(-?[\d,]+(?:\.\d{1,2})?)/i,
  );

  type Block = { dateRaw: string; lines: string[] };
  const blocks: Block[] = [];
  let current: Block | null = null;

  for (const line of lines) {
    if (!line) continue;
    if (isPeriodLine(line) || isSummaryLine(line) || isTableHeaderLine(line) || isIgnoredLine(line)) {
      if (current) {
        blocks.push(current);
        current = null;
      }
      continue;
    }
    const match = ROW_START_RE.exec(line);
    if (match) {
      if (current) blocks.push(current);
      current = { dateRaw: match[2], lines: [match[3] ?? ""] };
      continue;
    }
    if (current) current.lines.push(line);
  }
  if (current) blocks.push(current);

  const rows: IngestedTxn[] = [];
  let unreadable = 0;
  let prevBalance = openingPaise ?? null;

  for (const block of blocks) {
    const date = parseStatementDate(block.dateRaw);
    if (!date) {
      unreadable += 1;
      continue;
    }
    const parsed = parseBlock(block.lines, layout, prevBalance);
    if (!parsed) {
      unreadable += 1;
      continue;
    }
    let reconciled = true;
    if (parsed.balancePaise != null) {
      if (prevBalance == null) {
        const derivedOpening =
          parsed.balancePaise - (parsed.type === "income" ? parsed.amountPaise : -parsed.amountPaise);
        if (openingPaise === undefined) openingPaise = derivedOpening;
      } else {
        const expected =
          prevBalance + (parsed.type === "income" ? parsed.amountPaise : -parsed.amountPaise);
        if (expected !== parsed.balancePaise) reconciled = false;
      }
      prevBalance = parsed.balancePaise;
    }
    rows.push({
      date,
      amountPaise: parsed.amountPaise,
      type: parsed.type,
      narration: parsed.narration,
      balancePaise: parsed.balancePaise ?? undefined,
      reconciled,
    });
  }

  const rowDates = rows.map((row) => row.date).sort();
  const lastBalance = [...rows].reverse().find((row) => row.balancePaise != null)?.balancePaise;
  const closingPaise = explicitClosing ?? lastBalance;
  const from = period.from ?? rowDates[0] ?? null;
  const to = period.to ?? rowDates[rowDates.length - 1] ?? null;

  return {
    bank,
    bankName: BANK_NAMES[bank],
    accountTail,
    from,
    to,
    openingPaise,
    closingPaise,
    rows,
    unreadable,
  };
}
