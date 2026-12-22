export function isNilAmount(raw: string): boolean {
  const value = raw.trim();
  return value === "" || /^[-–—]+$/.test(value) || /^(?:nil|na|n\/a)$/i.test(value);
}

export function parseAmountPaise(raw: string): number | null {
  let value = raw.trim();
  if (!value || isNilAmount(value)) return null;
  let negative = false;
  if (/^\(.*\)$/.test(value)) {
    negative = true;
    value = value.slice(1, -1).trim();
  }
  const suffix = /\s*(?:cr|dr)\.?$/i.exec(value);
  if (suffix) value = value.slice(0, suffix.index).trim();
  if (/^[-+]/.test(value)) {
    if (value.startsWith("-")) negative = !negative;
    value = value.slice(1);
  }
  value = value.replace(/(?:₹|rs\.?|inr)/gi, "").replace(/[,\s]/g, "");
  if (!/^\d+(?:\.\d{1,2})?$/.test(value)) return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const paise = Math.round(number * 100);
  return negative ? -paise : paise;
}

export function looksLikeAmountToken(raw: string): boolean {
  const value = raw.trim();
  if (!value) return false;
  if (isNilAmount(value)) return true;
  if (parseAmountPaise(value) === null) return false;
  return /^(?:\(?-?(?:₹|rs\.?|inr)?\s?[\d,]+(?:\.\d{1,2})?(?:\s?(?:cr|dr)\.?)?\)?)$/i.test(value);
}

export function amountTypeHint(raw: string): "income" | "expense" | null {
  const value = raw.trim();
  if (/\bcr\.?$/i.test(value)) return "income";
  if (/\bdr\.?$/i.test(value)) return "expense";
  if (value.startsWith("-") || /^\(.*\)$/.test(value)) return "expense";
  if (value.startsWith("+")) return "income";
  return null;
}
