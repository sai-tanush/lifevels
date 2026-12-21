import type { Metadata } from "next";
import { TrendingDown } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { SpendingControls } from "@/components/finance/spending/spending-controls";
import {
  SpendingDayView,
  SpendingMonthView,
  SpendingWeekView,
} from "@/components/finance/spending/spending-views";
import type { SpendingView } from "@/components/finance/spending/links";
import { isValidISODate, todayISO, toISOMonth } from "@/lib/dates";
import { listCategories, materializeRecurring } from "@/server/services/finance";
import { listAccounts } from "@/server/services/accounts";
import {
  getSpendingDay,
  getSpendingMonth,
  getSpendingWeek,
  hasExpenseWithoutAccount,
  type SpendingFilters,
} from "@/server/services/spending";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Spending · Finance" };

export default async function FinanceSpendingPage({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string;
    date?: string;
    account?: string;
    category?: string;
  }>;
}) {
  const params = await searchParams;
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);

  const view: SpendingView =
    params.view === "day" || params.view === "month" || params.view === "week"
      ? params.view
      : "week";
  const date = params.date && isValidISODate(params.date) ? params.date : today;

  await materializeRecurring(today);
  const [accounts, categoryRows, showNoAccount] = await Promise.all([
    listAccounts(),
    listCategories("expense"),
    hasExpenseWithoutAccount(),
  ]);

  const accountParam = params.account ?? "";
  const account =
    accountParam === "none"
      ? "none"
      : accounts.some((row) => row.id === accountParam)
        ? accountParam
        : "";
  const categoryParam = params.category ?? "";
  const category = categoryRows.some((row) => row.id === categoryParam) ? categoryParam : "";

  const filters: SpendingFilters = {
    accountId: account === "" ? undefined : account,
    categoryId: category || undefined,
  };

  const [day, week, month] = await Promise.all([
    view === "day" ? getSpendingDay(date, filters) : Promise.resolve(null),
    view === "week" ? getSpendingWeek(date, filters, today) : Promise.resolve(null),
    view === "month" ? getSpendingMonth(toISOMonth(date), filters, today) : Promise.resolve(null),
  ]);

  const categories = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));

  return (
    <Page className="@container">
      <PageHeader
        icon={TrendingDown}
        title="Spending"
        description="Daily, weekly and monthly spending."
      />
      <FinanceNav />
      <SpendingControls
        view={view}
        date={date}
        today={today}
        account={account}
        category={category}
        accounts={accounts.map((row) => ({ id: row.id, name: row.name }))}
        categories={categories}
        showNoAccount={showNoAccount}
      />
      {day ? (
        <SpendingDayView data={day} today={today} account={account} category={category} />
      ) : null}
      {week ? (
        <SpendingWeekView data={week} today={today} account={account} category={category} />
      ) : null}
      {month ? (
        <SpendingMonthView data={month} today={today} account={account} category={category} />
      ) : null}
    </Page>
  );
}
