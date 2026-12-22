export const CAS_TRANSACTION_TYPES = [
  "purchase",
  "sip",
  "switch_in",
  "redemption",
  "switch_out",
  "other",
] as const;

export type CasTransactionType = (typeof CAS_TRANSACTION_TYPES)[number];

export type CasTransaction = {
  type: CasTransactionType;
  /** Original row text after the date. */
  description: string;
  /** ISO date (YYYY-MM-DD). */
  date: string;
  /** Positive paise; 0 when the statement had no amount. */
  amountPaise: number;
  /** Positive units. */
  units: number;
  /** NAV / price on the transaction date, when present. */
  nav: number | null;
};

export type CasScheme = {
  folio: string | null;
  amc: string | null;
  name: string;
  isin: string | null;
  amfiCode: string | null;
  units: number;
  nav: number | null;
  /** Value printed on the statement in paise, when present. */
  valuePaise: number | null;
  /** ISO date of the scheme's NAV / valuation. */
  valuationDate: string | null;
  transactions: CasTransaction[];
};

export type CasStatement = {
  /** ISO statement / valuation date from the header, when present. */
  statementDate: string | null;
  schemes: CasScheme[];
  /** Non-empty lines the parser could not interpret. */
  unreadableLines: number;
};
