export const PAISE_PER_RUPEE = 100;

export function rupeesToPaise(rupees: number): number {
  return Math.round(rupees * PAISE_PER_RUPEE);
}

export function paiseToRupees(paise: number): number {
  return paise / PAISE_PER_RUPEE;
}

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

const inrDecimalFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export type FormatINROptions = {
  /** Show two decimals even for whole rupees. Fractional paise show two decimals by default. */
  decimals?: boolean;
  /** Use compact Indian units: ₹1.2L, ₹3.4Cr. Defaults to false. */
  compact?: boolean;
  /** Render an explicit leading + for positive values. Defaults to false. */
  signed?: boolean;
};

/**
 * Format an integer paise amount as Indian rupees with Indian digit grouping
 * (e.g. paise 12500000 → "₹1,25,000"). Compact mode uses ₹1.2L / ₹3.4Cr.
 */
export function formatINR(paise: number, options: FormatINROptions = {}): string {
  const { decimals = false, compact = false, signed = false } = options;
  const value = paise / PAISE_PER_RUPEE;
  const sign = value < 0 ? "-" : signed && value > 0 ? "+" : "";
  const abs = Math.abs(value);

  if (compact) {
    const formatted = compactRupees(abs);
    return `${sign}${formatted}`;
  }

  const hasPaise = Math.round(paise) % PAISE_PER_RUPEE !== 0;
  const formatter = decimals || hasPaise ? inrDecimalFormatter : inrFormatter;
  const rendered = formatter.format(abs);
  return `${sign}${rendered}`;
}

function compactRupees(absRupees: number): string {
  const trim = (n: number) => {
    const fixed = n >= 100 ? n.toFixed(0) : n.toFixed(1);
    return fixed.replace(/\.0$/, "");
  };
  if (absRupees >= 1_00_00_000) return `₹${trim(absRupees / 1_00_00_000)}Cr`;
  if (absRupees >= 1_00_000) return `₹${trim(absRupees / 1_00_000)}L`;
  if (absRupees >= 1_000) return `₹${trim(absRupees / 1_000)}K`;
  return `₹${Math.round(absRupees)}`;
}

/** Sum integer paise safely. */
export function sumPaise(amounts: Array<number | null | undefined>): number {
  return amounts.reduce<number>((total, amount) => total + (amount ?? 0), 0);
}

/** Product-wide ceiling: Rs 100 crore = 1,00,00,00,000. */
export const MAX_AMOUNT_RUPEES = 1_000_000_000;
export const MAX_AMOUNT_PAISE = MAX_AMOUNT_RUPEES * PAISE_PER_RUPEE;

export const AMOUNT_ERROR_MESSAGES = {
  empty: "Enter an amount first.",
  invalid: "Enter a valid amount, numbers only.",
  negative: "Amount can't be negative.",
  zero: "Amount must be more than zero.",
  tooLarge: "That amount is too large.",
  decimals: "Use at most 2 decimal places.",
  expression: "Check the amount expression.",
} as const;

export type AmountErrorCode = keyof typeof AMOUNT_ERROR_MESSAGES;

export type AmountParseResult =
  | { ok: true; paise: number; rupees: number }
  | { ok: false; code: AmountErrorCode; message: string };

export type AmountParseOptions = {
  /** Allow zero. Defaults to false because most money fields must be above zero. */
  allowZero?: boolean;
  /** Allow a negative amount (e.g. a credit card opening balance). Defaults to false. */
  allowNegative?: boolean;
  /** Allow simple + - * / ( ) math expressions. Defaults to false. */
  allowMath?: boolean;
};

function amountFailure(code: AmountErrorCode): AmountParseResult {
  return { ok: false, code, message: AMOUNT_ERROR_MESSAGES[code] };
}

function amountSuccess(paise: number): AmountParseResult {
  return { ok: true, paise, rupees: paise / PAISE_PER_RUPEE };
}

/**
 * Parse a user-entered rupee amount into integer paise with a specific error
 * message. Accepts plain digits, Indian or western thousands commas, one
 * decimal point (up to 2 places), an optional leading ₹ and spaces. Negative
 * values are rejected unless allowNegative is set; math expressions are only
 * evaluated when allowMath is set.
 */
export function parseAmount(input: string, options: AmountParseOptions = {}): AmountParseResult {
  const { allowZero = false, allowNegative = false, allowMath = false } = options;
  const trimmed = input.trim();
  if (!trimmed) return amountFailure("empty");

  let text = trimmed;
  if (text.startsWith("₹")) text = text.slice(1).trim();
  text = text.replace(/\s+/g, "");
  if (!text) return amountFailure("empty");

  if (text.startsWith("-") && !allowNegative) return amountFailure("negative");
  if (text.startsWith("+")) return amountFailure("invalid");

  if (allowMath && /[+\-*/()]/.test(text)) {
    if (!/^[\d.,+\-*/()]+$/.test(text)) return amountFailure("invalid");
    const value = evaluateMoneyExpression(text);
    if (value === null) return amountFailure("expression");
    if (value < 0 && !allowNegative) return amountFailure("negative");
    if (Math.abs(value) > MAX_AMOUNT_RUPEES + 1e-9) return amountFailure("tooLarge");
    const rawPaise = value * PAISE_PER_RUPEE;
    if (Math.abs(rawPaise - Math.round(rawPaise)) > 1e-6) return amountFailure("decimals");
    const paise = Math.round(rawPaise);
    if (paise === 0 && !allowZero) return amountFailure("zero");
    return amountSuccess(paise);
  }

  let body = text;
  let negative = false;
  if (body.startsWith("-")) {
    negative = true;
    body = body.slice(1);
  }
  if (!body) return amountFailure("invalid");

  const pattern = /^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,2}(?:,\d{2})+,\d{3})(?:\.(\d+))?$/;
  const match = body.match(pattern);
  if (!match) return amountFailure("invalid");
  const fraction = match[1];
  if (fraction && fraction.length > 2) return amountFailure("decimals");

  const [intPart, fracPart = ""] = body.replace(/,/g, "").split(".");
  const integer = Number(intPart);
  if (!Number.isFinite(integer) || integer > MAX_AMOUNT_RUPEES) {
    return amountFailure("tooLarge");
  }
  const paise = integer * PAISE_PER_RUPEE + Number((fracPart + "00").slice(0, 2));
  if (paise > MAX_AMOUNT_PAISE) return amountFailure("tooLarge");
  const signedPaise = negative ? -paise : paise;
  if (signedPaise === 0 && !allowZero) return amountFailure("zero");
  return amountSuccess(signedPaise);
}

/** Backwards-compatible nullable wrapper around parseAmount. */
export function parseRupeesToPaise(input: string): number | null {
  const result = parseAmount(input);
  return result.ok ? result.paise : null;
}

/** True when the input has a math operator beyond a leading sign. */
export function isMathAmount(raw: string): boolean {
  return /[+\-*/()]/.test(raw.replace(/^[+-]/, ""));
}

/**
 * Safely evaluate simple rupee arithmetic ("120+80" → 200). Supports + - * /,
 * decimals and parentheses. Returns null for invalid or incomplete input.
 */
export function evaluateMoneyExpression(raw: string): number | null {
  const cleaned = raw.replace(/[₹,\s]/g, "");
  if (!cleaned || !/^[\d.+\-*/()]+$/.test(cleaned)) return null;
  if (cleaned.length > 48) return null;
  let index = 0;

  const peek = () => cleaned[index];

  function parseExpression(): number {
    let value = parseTerm();
    while (peek() === "+" || peek() === "-") {
      const operator = cleaned[index++];
      const right = parseTerm();
      value = operator === "+" ? value + right : value - right;
    }
    return value;
  }

  function parseTerm(): number {
    let value = parseFactor();
    while (peek() === "*" || peek() === "/") {
      const operator = cleaned[index++];
      const right = parseFactor();
      if (operator === "*") {
        value *= right;
      } else {
        if (right === 0) throw new Error("division by zero");
        value /= right;
      }
    }
    return value;
  }

  function parseFactor(): number {
    if (peek() === "+") {
      index += 1;
      return parseFactor();
    }
    if (peek() === "-") {
      index += 1;
      return -parseFactor();
    }
    if (peek() === "(") {
      index += 1;
      const value = parseExpression();
      if (peek() !== ")") throw new Error("unbalanced");
      index += 1;
      return value;
    }
    return parseNumber();
  }

  function parseNumber(): number {
    const start = index;
    while (index < cleaned.length && /[\d.]/.test(cleaned[index])) index += 1;
    const token = cleaned.slice(start, index);
    if (!/^(\d+(\.\d*)?|\.\d+)$/.test(token)) throw new Error("number expected");
    const value = Number(token);
    if (!Number.isFinite(value)) throw new Error("not finite");
    return value;
  }

  try {
    const value = parseExpression();
    if (index !== cleaned.length || !Number.isFinite(value)) return null;
    return Math.round(value * 1_000_000) / 1_000_000;
  } catch {
    return null;
  }
}
