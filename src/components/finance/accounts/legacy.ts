import type { AccountType } from "../types";

export type LegacyLabelRow = { account: string | null; count: number };

export type LegacyLabelCount = { label: string; count: number };

export function legacyLabelKey(label: string | null | undefined): string {
  return (label ?? "").trim();
}

export function legacyLabelTitle(label: string): string {
  return legacyLabelKey(label) || "No label";
}

/** Groups legacy transaction labels into one count per trimmed label, busiest first. */
export function groupLegacyLabels(rows: LegacyLabelRow[]): LegacyLabelCount[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const key = legacyLabelKey(row.account);
    map.set(key, (map.get(key) ?? 0) + Number(row.count || 0));
  }
  return [...map.entries()]
    .map(([label, count]) => ({ label, count }))
    .filter((row) => row.count > 0)
    .sort(
      (a, b) =>
        b.count - a.count || legacyLabelTitle(a.label).localeCompare(legacyLabelTitle(b.label)),
    );
}

export function suggestAccountType(label: string): AccountType {
  const value = label.toLowerCase();
  if (value.includes("credit") || value.includes("card")) return "credit_card";
  if (value.includes("cash")) return "cash";
  if (
    value.includes("wallet") ||
    value.includes("upi") ||
    value.includes("paytm") ||
    value.includes("phonepe") ||
    value.includes("gpay")
  ) {
    return "wallet";
  }
  if (value.includes("bank") || value.includes("savings") || value.includes("current")) {
    return "savings";
  }
  return "other";
}

export type LegacyChoice = {
  label: string;
  accountId?: string | null;
  /** When set, creates an account with this name (reusing an existing name). */
  newAccountName?: string | null;
};

export type LegacyPlanEntry =
  | { label: string; kind: "existing"; accountId: string }
  | { label: string; kind: "create"; name: string };

/**
 * Resolves each legacy label to an existing account id or a new account name.
 * Labels with no target are skipped.
 */
export function planLegacyAssignments(
  choices: LegacyChoice[],
  accounts: Array<{ id: string; name: string }>,
): LegacyPlanEntry[] {
  const byId = new Set(accounts.map((account) => account.id));
  const byName = new Map(accounts.map((account) => [account.name, account.id]));
  const out: LegacyPlanEntry[] = [];
  for (const choice of choices) {
    const createName = choice.newAccountName?.trim();
    if (createName) {
      const existingId = byName.get(createName);
      if (existingId) {
        out.push({ label: choice.label, kind: "existing", accountId: existingId });
      } else {
        out.push({ label: choice.label, kind: "create", name: createName });
      }
      continue;
    }
    if (choice.accountId && byId.has(choice.accountId)) {
      out.push({ label: choice.label, kind: "existing", accountId: choice.accountId });
    }
  }
  return out;
}
