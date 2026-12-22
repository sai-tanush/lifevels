import type { Metadata } from "next";
import { Repeat } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { RecurringManager } from "@/components/finance/recurring-manager";
import type { AccountOption, CategoryOption, HoldingOption, RecurringRow } from "@/components/finance/types";
import { todayISO } from "@/lib/dates";
import { listCategories, listRecurring, materializeRecurring } from "@/server/services/finance";
import { listAccounts, listPockets } from "@/server/services/accounts";
import { listHoldings } from "@/server/services/investments";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Recurring · Finance" };

export default async function FinanceRecurringPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);

  await materializeRecurring(today);

  const [categoryRows, recurringRows, accountRows, pocketRows, holdingRows] = await Promise.all([
    listCategories(),
    listRecurring(),
    listAccounts(),
    listPockets(),
    listHoldings(),
  ]);

  const categories: CategoryOption[] = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));
  const accounts: AccountOption[] = accountRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    institution: row.institution,
    color: row.color,
    archived: row.archived,
    pockets: pocketRows
      .filter((pocket) => pocket.accountId === row.id)
      .map((pocket) => ({
        id: pocket.id,
        name: pocket.name,
        ownership: pocket.ownership,
        archived: pocket.archived,
      })),
  }));
  const holdings: HoldingOption[] = holdingRows.map((row) => ({ id: row.id, name: row.name }));
  const pocketNameById = new Map(pocketRows.map((row) => [row.id, row.name]));
  const accountNameById = new Map(accountRows.map((row) => [row.id, row.name]));
  const holdingNameById = new Map(holdingRows.map((row) => [row.id, row.name]));
  const recurring: RecurringRow[] = recurringRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    amountPaise: row.amountPaise,
    categoryId: row.categoryId,
    frequency: row.frequency,
    dayOfMonth: row.dayOfMonth,
    startDate: row.startDate,
    endDate: row.endDate,
    account: row.accountId ? (accountNameById.get(row.accountId) ?? row.account) : row.account,
    accountId: row.accountId,
    pocketId: row.pocketId,
    pocketName: row.pocketId ? (pocketNameById.get(row.pocketId) ?? null) : null,
    holdingId: row.holdingId,
    holdingName: row.holdingId ? (holdingNameById.get(row.holdingId) ?? null) : null,
    note: row.note,
    active: row.active,
    lastRunDate: row.lastRunDate,
    categoryName: row.categoryName,
    categoryColor: row.categoryColor,
    categoryIcon: row.categoryIcon,
  }));

  return (
    <Page>
      <PageHeader
        icon={Repeat}
        title="Recurring"
        description="Rent, SIPs and subscriptions."
      />
      <FinanceNav />
      <RecurringManager
        recurring={recurring}
        categories={categories}
        accounts={accounts}
        holdings={holdings}
        today={today}
      />
    </Page>
  );
}
