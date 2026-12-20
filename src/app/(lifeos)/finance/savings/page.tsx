import type { Metadata } from "next";
import { PiggyBank } from "lucide-react";
import { Page } from "@/components/lifeos/page";
import { PageHeader } from "@/components/lifeos/page-header";
import { FinanceNav } from "@/components/finance/finance-nav";
import { SavingsManager } from "@/components/finance/savings-manager";
import type { SavingsGoalProgressItem } from "@/components/finance/types";
import { todayISO } from "@/lib/dates";
import { getSavingsGoalsWithProgress, listSavingsEntries } from "@/server/services/finance";
import { getAppSettings } from "@/server/settings";

export const metadata: Metadata = { title: "Savings · Finance" };

export default async function FinanceSavingsPage() {
  const { timezone } = await getAppSettings();
  const today = todayISO(timezone);
  const [progress, entries] = await Promise.all([
    getSavingsGoalsWithProgress(today),
    listSavingsEntries(),
  ]);

  const byGoal = new Map<string, typeof entries>();
  for (const entry of entries) {
    const list = byGoal.get(entry.goalId) ?? [];
    list.push(entry);
    byGoal.set(entry.goalId, list);
  }

  const goals: SavingsGoalProgressItem[] = progress.map((item) => ({
    goal: {
      id: item.goal.id,
      name: item.goal.name,
      targetPaise: item.goal.targetPaise,
      deadline: item.goal.deadline,
      note: item.goal.note,
      createdAt: item.goal.createdAt,
    },
    savedPaise: item.savedPaise,
    remainingPaise: item.remainingPaise,
    pct: item.pct,
    requiredMonthlyPaise: item.requiredMonthlyPaise,
    projectedDate: item.projectedDate,
    entryCount: item.entryCount,
    lastEntryDate: item.lastEntryDate,
    entries: (byGoal.get(item.goal.id) ?? []).map((entry) => ({
      id: entry.id,
      goalId: entry.goalId,
      date: entry.date,
      amountPaise: entry.amountPaise,
      note: entry.note,
    })),
  }));

  return (
    <Page>
      <PageHeader
        icon={PiggyBank}
        title="Savings goals"
        description="Track what you are setting aside, what it takes each month, and when you will get there."
      />
      <FinanceNav />
      <SavingsManager goals={goals} today={today} />
    </Page>
  );
}
