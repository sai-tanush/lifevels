import { sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { transactions, type FinAccount } from "@/server/db/schema";
import type { AccountBalance } from "@/server/services/accounts";
import { groupLegacyLabels } from "@/components/finance/accounts/legacy";
import type { AccountBalanceView, AccountView } from "@/components/finance/types";

export type LegacyLabelSummary = { label: string; count: number };

export function toAccountView(account: FinAccount): AccountView {
  return {
    id: account.id,
    name: account.name,
    type: account.type,
    institution: account.institution,
    last4: account.last4,
    openingBalancePaise: account.openingBalancePaise,
    openingDate: account.openingDate,
    color: account.color,
    note: account.note,
    archived: account.archived,
  };
}

export function toAccountBalanceView(row: AccountBalance): AccountBalanceView {
  const { account } = row;
  return {
    account: {
      id: account.id,
      name: account.name,
      type: account.type,
      institution: account.institution,
      last4: account.last4,
      openingBalancePaise: account.openingBalancePaise,
      openingDate: account.openingDate,
      color: account.color,
      note: account.note,
      archived: account.archived,
    },
    balancePaise: row.balancePaise,
    pockets: row.pockets.map((item) => ({
      pocket: {
        id: item.pocket.id,
        accountId: item.pocket.accountId,
        name: item.pocket.name,
        ownership: item.pocket.ownership,
        openingPaise: item.pocket.openingPaise,
        note: item.pocket.note,
        archived: item.pocket.archived,
      },
      balancePaise: item.balancePaise,
    })),
    unassignedPaise: row.unassignedPaise,
    othersPaise: row.othersPaise,
    minePaise: row.minePaise,
    liabilityPaise: row.liabilityPaise,
  };
}

/** Legacy labels still waiting on an account (transactions with no accountId). */
export async function getLegacyLabelCounts(): Promise<LegacyLabelSummary[]> {
  const db = await getDb();
  const rows = await db
    .select({
      account: transactions.account,
      count: sql<number>`count(*)`,
    })
    .from(transactions)
    .where(sql`${transactions.accountId} is null`)
    .groupBy(transactions.account);
  return groupLegacyLabels(
    rows.map((row) => ({ account: row.account, count: Number(row.count ?? 0) })),
  );
}
