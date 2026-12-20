import type { Metadata } from "next";
import { Target } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { MonthSwitcher } from "@/components/finance/month-switcher";
import { BudgetsManager } from "@/components/finance/budgets-manager";
import type { BudgetRow, CategoryOption } from "@/components/finance/types";
import { isISOMonth } from "@/components/finance/utils";
import { currentMonth } from "@/lib/dates";
import { getBudgetTotals, getBudgetVsActual, listCategories } from "@/server/services/finance";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Budgets · Finance" };

export default async function FinanceBudgetsPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string }>;
}) {
  const params = await searchParams;
  const { timezone } = await getAppSettings();
  const current = currentMonth(timezone);
  const month = isISOMonth(params.month) ? params.month : current;

  const [rows, totals, categoryRows] = await Promise.all([
    getBudgetVsActual(month),
    getBudgetTotals(month),
    listCategories("expense"),
  ]);

  const categories: CategoryOption[] = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));
  const budgetRows: BudgetRow[] = rows;

  return (
    <Page>
      <PageHeader
        icon={Target}
        title="Budgets"
        description="A monthly limit per expense category. Bars turn amber at 80% and red at 100%."
      />
      <FinanceNav />
      <div className="mb-8">
        <MonthSwitcher month={month} currentMonth={current} basePath="/finance/budgets" />
      </div>
      <BudgetsManager month={month} rows={budgetRows} categories={categories} totals={totals} />
    </Page>
  );
}
