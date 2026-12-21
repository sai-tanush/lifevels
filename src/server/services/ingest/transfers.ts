import { parseNarration } from "./normalize";

export type TransferAccount = {
  id: string;
  name: string;
  type: string;
  last4?: string | null;
  archived?: boolean;
};

export type TransferDetection = {
  candidate: boolean;
  reason: "other_account" | "card_bill" | "self" | null;
  otherAccountId: string | null;
};

const NAME_STOP_WORDS = new Set([
  "bank",
  "account",
  "savings",
  "current",
  "credit",
  "card",
  "wallet",
  "cash",
  "the",
  "and",
  "ltd",
  "limited",
  "personal",
  "joint",
]);

const VPA_RE = /[A-Za-z0-9][A-Za-z0-9._]*@[A-Za-z][A-Za-z0-9]*(?:\.[A-Za-z0-9]+)*/g;
const CARD_BILL_RE = /\b(?:credit\s+card|cc\s+payment|cardpay|billdesk)\b/i;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasLast4(text: string, last4: string): boolean {
  if (!/^\d{4}$/.test(last4)) return false;
  return new RegExp(`(?:^|\\D)${escapeRegExp(last4)}(?!\\d)`).test(text);
}

function accountNameTokens(name: string): string[] {
  return name
    .split(/[^A-Za-z0-9]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !NAME_STOP_WORDS.has(token.toLowerCase()));
}

function matchesAccountFullName(text: string, account: TransferAccount): boolean {
  const lower = text.toLowerCase();
  const fullName = account.name.replace(/\s+/g, " ").trim().toLowerCase();
  return fullName.length >= 3 && lower.includes(fullName);
}

function matchesAccountName(text: string, account: TransferAccount): boolean {
  if (matchesAccountFullName(text, account)) return true;
  const lower = text.toLowerCase();
  return accountNameTokens(account.name).some((token) =>
    new RegExp(`(?:^|[^a-z0-9])${escapeRegExp(token.toLowerCase())}(?:$|[^a-z0-9])`).test(lower),
  );
}

function findCardAccount(
  text: string,
  cards: TransferAccount[],
  requireMatch: boolean,
): TransferAccount | null {
  const byLast4 = cards.find((card) => card.last4 && hasLast4(text, card.last4));
  if (byLast4) return byLast4;
  const byName = cards.find((card) => matchesAccountName(text, card));
  if (byName) return byName;
  if (!requireMatch && cards.length === 1) return cards[0];
  return null;
}

export function detectTransfer(
  txn: { narration: string; type: "income" | "expense"; amountPaise?: number },
  context: { accountId: string; accounts: TransferAccount[] },
): TransferDetection {
  const narration = txn.narration.replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
  if (!narration) return { candidate: false, reason: null, otherAccountId: null };
  const otherAccounts = context.accounts.filter(
    (account) => account.id !== context.accountId && !account.archived,
  );
  const parsed = parseNarration(narration);
  const withoutVpa = narration.replace(VPA_RE, " ");
  const channelIsCardUse = parsed.channel === "pos" || parsed.channel === "atm";

  const billMatch = CARD_BILL_RE.exec(narration);
  if (billMatch) {
    const cards = otherAccounts.filter((account) => account.type === "credit_card");
    const isBilldesk = /billdesk/i.test(narration) && !/\b(?:credit\s+card|cc\s+payment|cardpay)\b/i.test(narration);
    const card = findCardAccount(narration, cards, isBilldesk);
    if (card) return { candidate: true, reason: "card_bill", otherAccountId: card.id };
    if (!isBilldesk) {
      return { candidate: true, reason: "card_bill", otherAccountId: null };
    }
  }

  if (!channelIsCardUse) {
    const byLast4 = otherAccounts.find((account) => account.last4 && hasLast4(narration, account.last4));
    if (byLast4) {
      return { candidate: true, reason: "other_account", otherAccountId: byLast4.id };
    }
    const byFullName = otherAccounts.find((account) => matchesAccountFullName(withoutVpa, account));
    if (byFullName) {
      return { candidate: true, reason: "other_account", otherAccountId: byFullName.id };
    }
    const byName = otherAccounts.find((account) => matchesAccountName(withoutVpa, account));
    if (byName) {
      return { candidate: true, reason: "other_account", otherAccountId: byName.id };
    }
  }

  if (/\bSELF\b/i.test(withoutVpa) || /\bSELF\b/i.test(narration)) {
    return { candidate: true, reason: "self", otherAccountId: null };
  }

  return { candidate: false, reason: null, otherAccountId: null };
}
