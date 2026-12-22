/** Default sender addresses for common Indian bank transaction alerts. */
export const DEFAULT_ALERT_SENDERS = [
  "alerts@hdfcbank.net",
  "alerts@hdfcbank.bank.in",
  "sbiatm@sbi.co.in",
  "donotreply@sbi.co.in",
  "credit_cards@icicibank.com",
  "alerts@axisbank.com",
  "alerts@kotak.com",
];

/** Fetch only messages whose subject/body mentions one of these. */
export const ALERT_KEYWORDS = ["debited", "credited", "spent", "withdrawn", "UPI"];
