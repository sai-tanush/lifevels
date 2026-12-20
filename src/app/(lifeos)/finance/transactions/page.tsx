import type { Metadata } from "next";
import { Receipt } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { TransactionsWorkspace } from "@/components/finance/transactions-workspace";
import type { CategoryOption, FinType, TransactionRow } from "@/components/finance/types";
import { isISOMonth } from "@/components/finance/utils";
import { currentMonth, todayISO } from "@/lib/dates";
import { listCategories, listTransactions, materializeRecurring } from "@/server/services/finance";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Transactions · Finance" };

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    category?: string;
    type?: string;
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
  const q = (params.q ?? "").trim().slice(0, 100);

  await materializeRecurring(today);

  const [categoryRows, transactionRows, anyTransactionRows] = await Promise.all([
    listCategories(),
    listTransactions({
      month: month === "all" ? undefined : month,
      categoryId: categoryId || undefined,
      type: type || undefined,
      search: q || undefined,
      limit: 5000,
    }),
    listTransactions({ limit: 1 }),
  ]);

  const categories: CategoryOption[] = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));

  const transactions: TransactionRow[] = transactionRows.map((row) => ({
    id: row.id,
    date: row.date,
    amountPaise: row.amountPaise,
    type: row.type,
    categoryId: row.categoryId,
    account: row.account,
    note: row.note,
    recurringId: row.recurringId,
    categoryName: row.categoryName,
    categoryColor: row.categoryColor,
    categoryIcon: row.categoryIcon,
  }));

  return (
    <Page>
      <PageHeader icon={Receipt} title="Transactions" description="Every rupee, in and out." />
      <FinanceNav />
      <TransactionsWorkspace
        categories={categories}
        transactions={transactions}
        today={today}
        currentMonth={current}
        filters={{ month, categoryId, type, q }}
        hasAnyTransactions={anyTransactionRows.length > 0}
        autoFocus={params.new === "1"}
      />
    </Page>
  );
}
