const MONTHS: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function build(year: number, month: number, day: number): string | null {
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function fullYear(value: string): number {
  const year = Number(value);
  if (value.length === 2) return 2000 + year;
  return year;
}

/** Parses common Indian alert date formats; falls back to the email date. */
export function parseAlertDate(text: string, fallbackIso: string): string {
  const iso = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
  if (iso) {
    const parsed = build(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    if (parsed) return parsed;
  }

  const numeric = /\b(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})\b/.exec(text);
  if (numeric) {
    const parsed = build(fullYear(numeric[3]), Number(numeric[2]), Number(numeric[1]));
    if (parsed) return parsed;
  }

  const dayMonthName =
    /\b(\d{1,2})[\s-]([A-Za-z]{3,9})[\s,-]+(\d{2,4})\b/.exec(text);
  if (dayMonthName) {
    const month = MONTHS[dayMonthName[2].toLowerCase()];
    if (month) {
      const parsed = build(fullYear(dayMonthName[3]), month, Number(dayMonthName[1]));
      if (parsed) return parsed;
    }
  }

  const monthNameDay =
    /\b([A-Za-z]{3,9})\s+(\d{1,2}),?\s+(\d{4})\b/.exec(text);
  if (monthNameDay) {
    const month = MONTHS[monthNameDay[1].toLowerCase()];
    if (month) {
      const parsed = build(Number(monthNameDay[3]), month, Number(monthNameDay[2]));
      if (parsed) return parsed;
    }
  }

  return fallbackIso;
}
