import type { Metadata } from "next";
import Link from "next/link";
import { Receipt } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { TransactionsWorkspace } from "@/components/finance/transactions-workspace";
import type { AccountOption, CategoryOption, FinType, TransactionRow } from "@/components/finance/types";
import { isISOMonth } from "@/components/finance/utils";
import { currentMonth, todayISO } from "@/lib/dates";
import { listCategories, listTransactions, materializeRecurring } from "@/server/services/finance";
import { listAccounts, listPockets } from "@/server/services/accounts";
import { getAppSettings } from "@/server/settings";
import { getGmailAccess } from "@/server/integrations/gmail";
import { countPendingAlerts } from "@/server/services/alerts/inbox";

export const metadata: Metadata = { title: "Transactions · Finance" };

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    category?: string;
    type?: string;
    account?: string;
    accountId?: string;
    q?: string;
    new?: string;
  }>;
}) {
  const params = await searchParams;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const current = currentMonth(timezone);

  const month = params.month === "all" ? "all" : isISOMonth(params.month) ? params.month : current;
  const categoryId = params.category?.trim() ?? "";
  const type: "" | FinType =
    params.type === "income" || params.type === "expense" ? params.type : "";
  const accountId = (params.accountId ?? params.account)?.trim() ?? "";
  const q = (params.q ?? "").trim().slice(0, 100);

  await materializeRecurring(today);

  const gmailAccess = await getGmailAccess();
  const [categoryRows, transactionRows, anyTransactionRows, accountRows, pocketRows, pendingAlerts] =
    await Promise.all([
      listCategories(),
      listTransactions({
        month: month === "all" ? undefined : month,
        categoryId: categoryId || undefined,
        type: type || undefined,
        accountId: accountId || undefined,
        search: q || undefined,
        limit: 5000,
      }),
      listTransactions({ limit: 1 }),
      listAccounts(),
      listPockets(),
      gmailAccess.allowed ? countPendingAlerts() : Promise.resolve(0),
    ]);

  const categories: CategoryOption[] = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));

  const pocketNameById = new Map(pocketRows.map((row) => [row.id, row.name]));
  const accountNameById = new Map(accountRows.map((row) => [row.id, row.name]));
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

  const transactions: TransactionRow[] = transactionRows.map((row) => ({
    id: row.id,
    date: row.date,
    amountPaise: row.amountPaise,
    type: row.type,
    categoryId: row.categoryId,
    account: row.accountId ? (accountNameById.get(row.accountId) ?? row.account) : row.account,
    accountId: row.accountId,
    pocketId: row.pocketId,
    pocketName: row.pocketId ? (pocketNameById.get(row.pocketId) ?? null) : null,
    note: row.note,
    recurringId: row.recurringId,
    categoryName: row.categoryName,
    categoryColor: row.categoryColor,
    categoryIcon: row.categoryIcon,
  }));

  return (
    <Page>
      <PageHeader
        icon={Receipt}
        title="Transactions"
        description="Every rupee, in and out."
        actions={
          pendingAlerts > 0 ? (
            <Button asChild variant="outline" size="sm" className="h-11 lg:h-9">
              <Link href="/finance/alerts">
                Review {pendingAlerts} alert{pendingAlerts === 1 ? "" : "s"}
              </Link>
            </Button>
          ) : undefined
        }
      />
      <FinanceNav />
      <TransactionsWorkspace
        categories={categories}
        accounts={accounts}
        transactions={transactions}
        today={today}
        currentMonth={current}
        filters={{ month, categoryId, type, accountId, q }}
        hasAnyTransactions={anyTransactionRows.length > 0}
        autoFocus={params.new === "1"}
      />
    </Page>
  );
}
