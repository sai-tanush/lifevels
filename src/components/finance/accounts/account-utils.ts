import { areaColorVar, type AreaColor } from "@/lib/area-colors";
import { ACCOUNT_TYPE_LABELS } from "@/lib/investments";
import { formatINR } from "@/lib/money";
import type { AccountType, PocketOwnership } from "../types";

export const ACCOUNT_GROUPS: ReadonlyArray<{
  key: string;
  label: string;
  types: readonly AccountType[];
}> = [
  { key: "bank", label: "Bank accounts", types: ["savings", "current"] },
  { key: "card", label: "Cards", types: ["credit_card"] },
  { key: "cash", label: "Cash", types: ["cash"] },
  { key: "wallet", label: "Wallets", types: ["wallet"] },
  { key: "other", label: "Other", types: ["other"] },
];

export function accountTypeLabel(type: AccountType): string {
  return ACCOUNT_TYPE_LABELS[type] ?? type;
}

export const ACCOUNT_TYPE_OPTIONS = (
  Object.keys(ACCOUNT_TYPE_LABELS) as AccountType[]
).map((value) => ({ value, label: ACCOUNT_TYPE_LABELS[value] }));

export function groupAccounts<T extends { type: AccountType }>(
  accounts: T[],
): { key: string; label: string; accounts: T[] }[] {
  return ACCOUNT_GROUPS.map((group) => ({
    key: group.key,
    label: group.label,
    accounts: accounts.filter((account) => group.types.includes(account.type)),
  })).filter((group) => group.accounts.length > 0);
}

export type AccountBalanceLike = {
  balancePaise: number;
  othersPaise: number;
  liabilityPaise: number;
  unassignedPaise: number;
  pockets: Array<{
    pocket: {
      id: string;
      name: string;
      ownership: PocketOwnership;
      archived?: boolean;
    };
    balancePaise: number;
  }>;
};

export type AccountTotals = {
  inAccountsPaise: number;
  heldForOthersPaise: number;
  cardDuesPaise: number;
  yoursPaise: number;
};

export function summarizeAccountBalances(
  balances: Array<Pick<AccountBalanceLike, "balancePaise" | "othersPaise" | "liabilityPaise">>,
): AccountTotals {
  let inAccountsPaise = 0;
  let heldForOthersPaise = 0;
  let cardDuesPaise = 0;
  for (const row of balances) {
    if (row.balancePaise > 0) inAccountsPaise += row.balancePaise;
    cardDuesPaise += row.liabilityPaise;
    heldForOthersPaise += row.othersPaise;
  }
  return {
    inAccountsPaise,
    heldForOthersPaise,
    cardDuesPaise,
    yoursPaise: inAccountsPaise - heldForOthersPaise - cardDuesPaise,
  };
}

/** Signed balance label; negative balances (cards) read as an amount due. */
export function accountBalanceLabel(balancePaise: number): string {
  if (balancePaise < 0) return `${formatINR(-balancePaise)} due`;
  return formatINR(balancePaise);
}

export function pocketOwnerLabel(ownership: PocketOwnership): string {
  return ownership === "others" ? "Held for others" : "Mine";
}

const POCKET_COLORS: AreaColor[] = [
  "blue",
  "green",
  "orange",
  "purple",
  "pink",
  "yellow",
  "brown",
  "red",
  "gray",
];

export type PocketBarSegment = {
  key: string;
  label: string;
  paise: number;
  colorVar: string;
};

export function pocketBarSegments(
  row: Pick<AccountBalanceLike, "pockets" | "unassignedPaise">,
): PocketBarSegment[] {
  const segments: PocketBarSegment[] = [];
  let index = 0;
  for (const item of row.pockets) {
    if (item.balancePaise <= 0) continue;
    const color = POCKET_COLORS[index % POCKET_COLORS.length];
    segments.push({
      key: item.pocket.id,
      label: item.pocket.name,
      paise: item.balancePaise,
      colorVar: areaColorVar(color),
    });
    index += 1;
  }
  if (row.unassignedPaise > 0) {
    segments.push({
      key: "unassigned",
      label: "Unassigned",
      paise: row.unassignedPaise,
      colorVar: "var(--text-muted)",
    });
  }
  return segments;
}

export function pocketBarLabel(
  row: Pick<AccountBalanceLike, "pockets" | "unassignedPaise">,
): string {
  const parts = pocketBarSegments(row).map(
    (segment) => `${segment.label} ${formatINR(segment.paise)}`,
  );
  return parts.length > 0 ? `Parts: ${parts.join(", ")}` : "No money split into parts";
}
