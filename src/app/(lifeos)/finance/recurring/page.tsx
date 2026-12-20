import type { Metadata } from "next";
import { Repeat } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { RecurringManager } from "@/components/finance/recurring-manager";
import type { CategoryOption, RecurringRow } from "@/components/finance/types";
import { todayISO } from "@/lib/dates";
import { listCategories, listRecurring, materializeRecurring } from "@/server/services/finance";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Recurring · Finance" };

export default async function FinanceRecurringPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);

  await materializeRecurring(today);

  const [categoryRows, recurringRows] = await Promise.all([listCategories(), listRecurring()]);

  const categories: CategoryOption[] = categoryRows.map((row) => ({
    id: row.id,
    name: row.name,
    type: row.type,
    icon: row.icon,
    color: row.color,
  }));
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
    account: row.account,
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
        description="Rent, SIPs and subscriptions. Due entries are generated automatically when you open finance."
      />
      <FinanceNav />
      <RecurringManager recurring={recurring} categories={categories} today={today} />
    </Page>
  );
}
