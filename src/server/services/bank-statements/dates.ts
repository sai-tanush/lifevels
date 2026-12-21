import { isValidISODate } from "@/lib/dates";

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

export const STATEMENT_DATE_TOKEN =
  "(?:\\d{4}[-/]\\d{1,2}[-/]\\d{1,2}|\\d{1,2}[-/]\\d{1,2}[-/]\\d{2,4}|\\d{1,2}[-\\s][A-Za-z]{3,9}[-\\s]\\d{2,4})";

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function isoDate(year: number, month: number, day: number): string | null {
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null;
  const iso = `${year}-${pad2(month)}-${pad2(day)}`;
  return isValidISODate(iso) ? iso : null;
}

function normalizeYear(year: number): number {
  if (year >= 100) return year;
  return year >= 70 ? 1900 + year : 2000 + year;
}

export function parseStatementDate(raw: string): string | null {
  const value = raw.trim().replace(/\s+/g, " ");
  if (!value) return null;

  let match = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})$/.exec(value);
  if (match) return isoDate(Number(match[1]), Number(match[2]), Number(match[3]));

  match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})$/.exec(value);
  if (match) {
    const year = normalizeYear(Number(match[3]));
    const first = Number(match[1]);
    const second = Number(match[2]);
    const dayFirst = isoDate(year, second, first);
    if (dayFirst) return dayFirst;
    return isoDate(year, first, second);
  }

  match = /^(\d{1,2})[-\s]([A-Za-z]{3,9})[-\s](\d{2,4})$/.exec(value);
  if (match) {
    const month =
      MONTHS[match[2].slice(0, 4).toLowerCase()] ?? MONTHS[match[2].slice(0, 3).toLowerCase()];
    if (!month) return null;
    return isoDate(normalizeYear(Number(match[3])), month, Number(match[1]));
  }

  match = /^([A-Za-z]{3,9})[-\s](\d{1,2}),?[-\s](\d{2,4})$/.exec(value);
  if (match) {
    const month = MONTHS[match[1].slice(0, 3).toLowerCase()];
    if (!month) return null;
    return isoDate(normalizeYear(Number(match[3])), month, Number(match[2]));
  }
  return null;
}
