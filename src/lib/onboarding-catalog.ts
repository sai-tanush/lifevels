import type { TrackerDirection, TrackerKind, TrackerPeriod } from "@/server/db/schema";

export { isValidTimeZone } from "@/lib/timezones";

export const TOUR_IDS = ["dashboard", "daily", "goals", "finance", "gym"] as const;
export type TourId = (typeof TOUR_IDS)[number];

export const ONBOARDING_KEYS = {
  status: "onboarding.status",
  step: "onboarding.step",
  tour: {
    dashboard: "tour.dashboard.seen",
    daily: "tour.daily.seen",
    goals: "tour.goals.seen",
    finance: "tour.finance.seen",
    gym: "tour.gym.seen",
  },
  tourSeen: (id: TourId) => `tour.${id}.seen`,
  whatsnewSeenVersion: "whatsnew.seen_version",
  hunterEnabled: "hunter.enabled",
  sampleData: "onboarding.sample_data",
} as const;

export const ONBOARDING_STATUSES = ["pending", "in_progress", "completed", "skipped"] as const;
export type OnboardingStatus = (typeof ONBOARDING_STATUSES)[number];

export const TOTAL_WIZARD_STEPS = 7;
export const PLANNER_YEAR = 2027;

export const SEEDED_AREA_NAMES = [
  "Health",
  "Career",
  "Finance",
  "Learning",
  "Hobbies",
  "Relationships",
] as const;

export const SEEDED_TRACKER_NAMES = ["Badminton", "Reading", "Meditation"] as const;

/** Set once a user creates a tracker (wizard or Hobbies) outside the legacy seed. */
export const USER_TRACKER_CREATED_KEY = "trackers.user_created";

export type SeedArea = {
  name: (typeof SEEDED_AREA_NAMES)[number];
  icon: string;
  color: "green" | "blue" | "orange" | "purple" | "yellow" | "pink";
  description: string;
};

export const SEEDED_AREAS: SeedArea[] = [
  { name: "Health", icon: "heart-pulse", color: "green", description: "Body, sleep and energy." },
  { name: "Career", icon: "briefcase", color: "blue", description: "Work, craft and income." },
  {
    name: "Finance",
    icon: "wallet",
    color: "orange",
    description: "Spending, saving and investing.",
  },
  {
    name: "Learning",
    icon: "book-open",
    color: "purple",
    description: "Courses, books and practice.",
  },
  {
    name: "Hobbies",
    icon: "palette",
    color: "yellow",
    description: "Badminton, reading and play.",
  },
  { name: "Relationships", icon: "users", color: "pink", description: "Family and friends." },
];

/** Step shown when opening the wizard: resume after the last completed step, or start over when done. */
export function resumeStep(
  status: string | null | undefined,
  lastCompleted: number | string | null | undefined,
): number {
  if (status === "completed") return 1;
  const parsed = Number(lastCompleted);
  if (!Number.isFinite(parsed) || parsed < 1) return 1;
  if (parsed >= TOTAL_WIZARD_STEPS) return TOTAL_WIZARD_STEPS;
  return Math.floor(parsed) + 1;
}

export function plannerYearFor(isoDate: string): number {
  return Math.max(PLANNER_YEAR, Number(isoDate.slice(0, 4)));
}

export type GoalTemplate = {
  id: string;
  title: string;
  targetValue: number;
  unit: string;
  metricSource: string | null;
  areaName: string | null;
};

export const GOAL_TEMPLATES: GoalTemplate[] = [
  {
    id: "train",
    title: "Train 150 times",
    targetValue: 150,
    unit: "sessions",
    metricSource: "gym.sessions.count",
    areaName: "Health",
  },
  {
    id: "save",
    title: "Save ₹5,00,000",
    targetValue: 500000,
    unit: "₹",
    metricSource: "finance.savings.total",
    areaName: "Finance",
  },
  {
    id: "read",
    title: "Read 18 books",
    targetValue: 18,
    unit: "books",
    metricSource: null,
    areaName: "Learning",
  },
  {
    id: "study",
    title: "Study 200 hours",
    targetValue: 200,
    unit: "hours",
    metricSource: "learning.hours.sum",
    areaName: "Learning",
  },
  {
    id: "run",
    title: "Run 500 km",
    targetValue: 500,
    unit: "km",
    metricSource: null,
    areaName: "Health",
  },
  {
    id: "posts",
    title: "Publish 12 posts",
    targetValue: 12,
    unit: "posts",
    metricSource: null,
    areaName: "Career",
  },
];

export type GoalDraft = {
  title: string;
  targetValue: number;
  unit: string;
  metricSource: string | null;
  areaName: string | null;
  periodStart: string;
  periodEnd: string;
};

export function templateToGoal(template: GoalTemplate, year: number): GoalDraft {
  return {
    title: template.title,
    targetValue: template.targetValue,
    unit: template.unit,
    metricSource: template.metricSource,
    areaName: template.areaName,
    periodStart: `${year}-01-01`,
    periodEnd: `${year}-12-31`,
  };
}

export function customGoalDraft(
  input: {
    title: string;
    targetValue: number;
    unit?: string | null;
    areaName?: string | null;
  },
  year: number,
): GoalDraft {
  return {
    title: input.title.trim(),
    targetValue: input.targetValue,
    unit: input.unit?.trim() || "times",
    metricSource: null,
    areaName: input.areaName ?? null,
    periodStart: `${year}-01-01`,
    periodEnd: `${year}-12-31`,
  };
}

export type TrackerPreset = {
  id: string;
  name: string;
  label: string;
  hint: string;
  icon: string;
  kind: TrackerKind;
  unit: string;
  targetValue: number;
  targetPeriod: TrackerPeriod;
  targetDirection: TrackerDirection;
  areaName: string | null;
};

export const TRACKER_PRESETS: TrackerPreset[] = [
  {
    id: "badminton",
    name: "Badminton",
    label: "Badminton",
    hint: "Weekly minutes on court",
    icon: "activity",
    kind: "duration",
    unit: "min",
    targetValue: 120,
    targetPeriod: "week",
    targetDirection: "at_least",
    areaName: "Hobbies",
  },
  {
    id: "reading",
    name: "Reading",
    label: "Reading",
    hint: "Pages a day",
    icon: "book-open",
    kind: "count",
    unit: "pages",
    targetValue: 20,
    targetPeriod: "day",
    targetDirection: "at_least",
    areaName: "Learning",
  },
  {
    id: "meditation",
    name: "Meditation",
    label: "Meditation",
    hint: "A daily sit",
    icon: "brain",
    kind: "bool",
    unit: "",
    targetValue: 1,
    targetPeriod: "day",
    targetDirection: "at_least",
    areaName: "Health",
  },
  {
    id: "journaling",
    name: "Journaling",
    label: "Journaling",
    hint: "A few lines a day",
    icon: "pen-line",
    kind: "bool",
    unit: "",
    targetValue: 1,
    targetPeriod: "day",
    targetDirection: "at_least",
    areaName: "Health",
  },
  {
    id: "water",
    name: "Water",
    label: "Water",
    hint: "Glasses a day",
    icon: "leaf",
    kind: "count",
    unit: "glasses",
    targetValue: 8,
    targetPeriod: "day",
    targetDirection: "at_least",
    areaName: "Health",
  },
  {
    id: "walking",
    name: "Walking",
    label: "Walking",
    hint: "Minutes a day",
    icon: "footprints",
    kind: "duration",
    unit: "min",
    targetValue: 30,
    targetPeriod: "day",
    targetDirection: "at_least",
    areaName: "Health",
  },
];

export const BUDGET_SUGGESTIONS = [
  { categoryName: "Rent", percent: 25 },
  { categoryName: "Food", percent: 15 },
  { categoryName: "Groceries", percent: 10 },
  { categoryName: "Transport", percent: 8 },
  { categoryName: "Shopping", percent: 7 },
  { categoryName: "Bills & Utilities", percent: 7 },
  { categoryName: "Subscriptions", percent: 3 },
  { categoryName: "Health", percent: 4 },
  { categoryName: "Entertainment", percent: 4 },
  { categoryName: "Travel", percent: 7 },
  { categoryName: "Investments/SIP", percent: 10 },
] as const;

export function suggestedBudgetPaise(monthlyIncomePaise: number, percent: number): number {
  return Math.round((monthlyIncomePaise * percent) / 100);
}

export const DEFAULT_DAILY_QUEST_PREVIEW =
  "Daily quest: 20 push-ups, 20 sit-ups, 20 squats, 1 km run.";

export const MAX_AREA_NAME_LENGTH = 60;
export const MAX_CUSTOM_AREAS = 12;

export function normalizeAreaName(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function areaNameKey(value: string): string {
  return normalizeAreaName(value).toLowerCase();
}

export function findAreaMatch(names: readonly string[], candidate: string): string | null {
  const key = areaNameKey(candidate);
  if (!key) return null;
  return names.find((name) => areaNameKey(name) === key) ?? null;
}

export type AreaSelectionInput = {
  selected: string[];
  custom: string[];
};

export type GoalStepInput = {
  year: number;
  theme: string;
  goals: GoalDraft[];
};

export type TrackerStepInput = {
  presets: string[];
  screenTime: boolean;
};

export type AccountDraft = {
  name: string;
  type: "savings" | "current" | "credit_card" | "cash" | "wallet" | "other";
  openingBalancePaise: number;
  last4?: string | null;
  pocket?: {
    name: string;
    amountPaise: number;
  } | null;
};

export type MoneyStepInput = {
  accounts: AccountDraft[];
  budgets: Array<{ categoryName: string; limitPaise: number }>;
};

export type HunterStepInput = {
  enabled: boolean;
  playerName: string;
};

export type OnboardingSummary = {
  areas: string[];
  goals: string[];
  trackers: string[];
  accounts: string[];
  budgets: Array<{ categoryName: string; limitPaise: number }>;
  hunterEnabled: boolean;
  hunterName: string;
  theme: string;
};
