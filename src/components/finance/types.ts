export type FinType = "income" | "expense";

export type AccountType =
  | "savings"
  | "current"
  | "credit_card"
  | "cash"
  | "wallet"
  | "other";

export type PocketOwnership = "mine" | "others";

export type PocketOption = {
  id: string;
  name: string;
  ownership: PocketOwnership;
  archived?: boolean;
};

export type AccountOption = {
  id: string;
  name: string;
  type: AccountType;
  institution?: string | null;
  color?: string;
  archived?: boolean;
  pockets: PocketOption[];
};

export type HoldingOption = {
  id: string;
  name: string;
};

export type AccountView = {
  id: string;
  name: string;
  type: AccountType;
  institution: string | null;
  last4?: string | null;
  openingBalancePaise: number;
  openingDate: string;
  color: string;
  note: string | null;
  archived: boolean;
};

export type PocketView = {
  id: string;
  accountId: string;
  name: string;
  ownership: PocketOwnership;
  openingPaise: number;
  note: string | null;
  archived: boolean;
};

export type PocketBalanceView = {
  pocket: PocketView;
  balancePaise: number;
};

export type AccountBalanceView = {
  account: AccountView;
  balancePaise: number;
  pockets: PocketBalanceView[];
  unassignedPaise: number;
  othersPaise: number;
  minePaise: number;
  liabilityPaise: number;
};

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
  accountId: string | null;
  pocketId: string | null;
  pocketName: string | null;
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
  accountId: string | null;
  pocketId: string | null;
  pocketName: string | null;
  holdingId: string | null;
  holdingName: string | null;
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
