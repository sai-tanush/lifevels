const AMOUNT_RE = /(?:₹|\brs\.?|\binr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/gi;

/** First positive INR amount in an alert, in integer paise. */
export function parseAmountPaise(text: string): number | null {
  for (const match of text.matchAll(AMOUNT_RE)) {
    const raw = match[1].replace(/,/g, "");
    const value = Number(raw);
    if (!Number.isFinite(value) || value <= 0) continue;
    const paise = Math.round(value * 100);
    if (paise > 0) return paise;
  }
  return null;
}
