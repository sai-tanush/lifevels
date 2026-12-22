import { and, eq, isNull, or } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { transactions } from "@/server/db/schema";
import { createAccount, listAccounts } from "@/server/services/accounts";
import type { ISODate } from "@/lib/dates";
import {
  planLegacyAssignments,
  type LegacyChoice,
} from "@/components/finance/accounts/legacy";

export type LegacyAssignInput = LegacyChoice;

export type LegacyAssignResult = {
  assigned: number;
  createdAccounts: number;
};

/**
 * Links legacy (accountId-less) transactions to real accounts, creating a new
 * account for labels the user chose to create. Runs in one transaction.
 */
export async function assignLegacyTransactions(
  entries: LegacyAssignInput[],
  today: ISODate,
): Promise<LegacyAssignResult> {
  const db = await getDb();
  const existing = await listAccounts({ includeArchived: true });
  const plan = planLegacyAssignments(entries, existing);
  const byName = new Map(existing.map((account) => [account.name, account.id]));
  let createdAccounts = 0;

  const targets: Array<{ label: string; accountId: string; accountName: string }> = [];
  for (const entry of plan) {
    if (entry.kind === "existing") {
      const account = existing.find((row) => row.id === entry.accountId);
      if (!account) continue;
      targets.push({
        label: entry.label,
        accountId: account.id,
        accountName: account.name,
      });
      continue;
    }
    const name = entry.name;
    let accountId = byName.get(name);
    if (!accountId) {
      const created = await createAccount({
        name,
        type: "savings",
        institution: null,
        openingBalancePaise: 0,
        openingDate: today,
        color: "gray",
        note: null,
      });
      accountId = created.id;
      byName.set(created.name, created.id);
      createdAccounts += 1;
    }
    targets.push({ label: entry.label, accountId, accountName: name });
  }

  let assigned = 0;
  db.transaction((tx) => {
    for (const target of targets) {
      const labelMatch =
        target.label === ""
          ? or(isNull(transactions.account), eq(transactions.account, ""))
          : eq(transactions.account, target.label);
      const rows = tx
        .update(transactions)
        .set({
          accountId: target.accountId,
          pocketId: null,
          account: target.accountName,
        })
        .where(and(isNull(transactions.accountId), labelMatch))
        .returning({ id: transactions.id })
        .all();
      assigned += rows.length;
    }
  });

  return { assigned, createdAccounts };
}
