export type FinType = "income" | "expense";

export type CategoryOption = {
  id: string;
  name: string;
  type: FinType;
  icon: string;
  color: string;
};

export type TransactionRow = {
  id: string;
  date: string;
  amountPaise: number;
  type: FinType;
  categoryId: string | null;
  account: string | null;
  note: string | null;
  recurringId: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
};

export type RecurringRow = {
  id: string;
  name: string;
  type: FinType;
  amountPaise: number;
  categoryId: string | null;
  frequency: "daily" | "weekly" | "monthly" | "yearly";
  dayOfMonth: number | null;
  startDate: string;
  endDate: string | null;
  account: string | null;
  note: string | null;
  active: boolean;
  lastRunDate: string | null;
  categoryName: string | null;
  categoryColor: string | null;
  categoryIcon: string | null;
};

export type BudgetRow = {
  budgetId: string;
  categoryId: string;
  name: string;
  color: string;
  icon: string;
  limitPaise: number;
  spentPaise: number;
  pct: number;
  status: "ok" | "warning" | "over";
};

export type SavingsGoalItem = {
  id: string;
  name: string;
  targetPaise: number;
  deadline: string | null;
  note: string | null;
  createdAt: string | Date;
};

export type SavingsEntryItem = {
  id: string;
  goalId: string;
  date: string;
  amountPaise: number;
  note: string | null;
};

export type SavingsGoalProgressItem = {
  goal: SavingsGoalItem;
  savedPaise: number;
  remainingPaise: number;
  pct: number;
  requiredMonthlyPaise: number | null;
  projectedDate: string | null;
  entryCount: number;
  lastEntryDate: string | null;
  entries: SavingsEntryItem[];
};
