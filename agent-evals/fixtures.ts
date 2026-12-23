/** Pinned planner fixtures for the evaluation harness. No fixture touches data/planner.db. */

export type FixtureAccount = {
  name: string;
  type: "savings" | "current" | "credit_card" | "cash" | "wallet" | "other";
  institution?: string | null;
};

export type FixtureCategory = {
  name: string;
  type: "income" | "expense";
};

export type FixtureHabit = {
  name: string;
  kind: "bool" | "count" | "duration" | "number";
  unit?: string;
  targetValue?: number;
  targetPeriod?: "day" | "week" | "month";
};

export type FixtureExercise = {
  name: string;
  muscleGroup: "chest" | "back" | "legs" | "shoulders" | "arms" | "core" | "cardio" | "full_body" | "mobility";
  stat: "STR" | "AGI" | "VIT" | "END";
};

export type FixtureTask = {
  title: string;
  dueDate?: string | null;
};

export type FixtureRecentExpense = {
  description: string;
  category: string;
  amountRupees: number;
  daysAgo: number;
};

export type AgentEvalFixture = {
  accounts: FixtureAccount[];
  categories: FixtureCategory[];
  habits: FixtureHabit[];
  openTasks: FixtureTask[];
  exercises: FixtureExercise[];
  recentExpenses: FixtureRecentExpense[];
  today: string;
  timezone: string;
};

const DEFAULT_CATEGORIES: FixtureCategory[] = [
  { name: "Salary", type: "income" },
  { name: "Freelance", type: "income" },
  { name: "Interest", type: "income" },
  { name: "Other", type: "income" },
  { name: "Rent", type: "expense" },
  { name: "Food", type: "expense" },
  { name: "Groceries", type: "expense" },
  { name: "Transport", type: "expense" },
  { name: "Shopping", type: "expense" },
  { name: "Bills & Utilities", type: "expense" },
  { name: "Subscriptions", type: "expense" },
  { name: "Health", type: "expense" },
  { name: "Education", type: "expense" },
  { name: "Travel", type: "expense" },
  { name: "Entertainment", type: "expense" },
  { name: "Investments/SIP", type: "expense" },
  { name: "Gifts", type: "expense" },
  { name: "Other", type: "expense" },
];

const HABITS: FixtureHabit[] = [
  { name: "Meditation", kind: "bool", targetValue: 1, targetPeriod: "day" },
  { name: "Reading", kind: "count", unit: "pages", targetValue: 20, targetPeriod: "day" },
  { name: "Gym", kind: "duration", unit: "min", targetValue: 240, targetPeriod: "week" },
  { name: "Morning Exercise", kind: "bool", targetValue: 1, targetPeriod: "day" },
  { name: "Exercise Bike", kind: "duration", unit: "min", targetValue: 120, targetPeriod: "week" },
  { name: "Badminton", kind: "duration", unit: "min", targetValue: 60, targetPeriod: "week" },
];

const EXERCISES: FixtureExercise[] = [
  { name: "Bench Press", muscleGroup: "chest", stat: "STR" },
  { name: "Push-ups", muscleGroup: "chest", stat: "STR" },
  { name: "Squats", muscleGroup: "legs", stat: "STR" },
  { name: "Deadlift", muscleGroup: "back", stat: "STR" },
  { name: "Plank", muscleGroup: "core", stat: "END" },
  { name: "Running", muscleGroup: "cardio", stat: "END" },
];

const RECENT_EXPENSES: FixtureRecentExpense[] = [
  { description: "Lunch at office", category: "Food", amountRupees: 180, daysAgo: 1 },
  { description: "Auto to office", category: "Transport", amountRupees: 60, daysAgo: 2 },
  { description: "Groceries weekly", category: "Groceries", amountRupees: 1200, daysAgo: 3 },
];

const TODAY = "2026-12-22";
const TIMEZONE = "Asia/Kolkata";

export const FIXTURES: Record<string, AgentEvalFixture> = {
  single: {
    accounts: [{ name: "HDFC Savings", type: "savings", institution: "HDFC" }],
    categories: DEFAULT_CATEGORIES,
    habits: HABITS,
    openTasks: [
      { title: "Call the dentist" },
      { title: "Pay electricity bill" },
      { title: "Buy groceries" },
    ],
    exercises: EXERCISES,
    recentExpenses: RECENT_EXPENSES,
    today: TODAY,
    timezone: TIMEZONE,
  },
  multi: {
    accounts: [
      { name: "HDFC Savings", type: "savings", institution: "HDFC" },
      { name: "HDFC Current", type: "current", institution: "HDFC" },
      { name: "ICICI Credit Card", type: "credit_card", institution: "ICICI" },
    ],
    categories: DEFAULT_CATEGORIES,
    habits: HABITS,
    openTasks: [
      { title: "Call the dentist" },
      { title: "Call the bank" },
      { title: "Pay electricity bill" },
      { title: "Buy milk" },
      { title: "Submit expense report" },
    ],
    exercises: EXERCISES,
    recentExpenses: RECENT_EXPENSES,
    today: TODAY,
    timezone: TIMEZONE,
  },
};

export const FIXTURE_NAMES = Object.keys(FIXTURES);

/** Pinned "now" for a fixture: 10:30 local time on the fixture's today. */
export function fixtureNow(fixture: AgentEvalFixture): Date {
  const [year, month, day] = fixture.today.split("-").map(Number);
  const guess = Date.UTC(year, month - 1, day, 10, 30);
  // Compute the timezone offset at the guess so 10:30 local maps to the right UTC instant.
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: fixture.timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
  const parts = formatter.formatToParts(new Date(guess));
  const map: Record<string, number> = {};
  for (const part of parts) {
    if (part.type !== "literal") map[part.type] = Number(part.value);
  }
  const asUtc = Date.UTC(map.year, map.month - 1, map.day, map.hour, map.minute);
  const offset = asUtc - guess;
  return new Date(guess - offset);
}
