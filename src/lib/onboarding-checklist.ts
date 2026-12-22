export type OnboardingChecklistFacts = {
  year: number;
  theme: string;
  yearlyGoals: number;
  nonSeededTrackers: number;
  budgets: number;
  accounts: number;
  expenses: number;
  workoutsOrTrackerEntries: number;
  completedTasks: number;
  calendarConnected: boolean;
  hunterName: string | null;
  hunterEnabled?: boolean;
};

export type OnboardingChecklistItem = {
  key: string;
  label: string;
  href: string;
  done: boolean;
  optional?: boolean;
};

export const CHECKLIST_STEP_XP = 25;
export const CHECKLIST_BONUS_XP = 100;
export const CHECKLIST_BONUS_SOURCE_ID = "onboarding-checklist-complete";

export const SEEDED_TRACKER_NAMES = ["Badminton", "Reading", "Meditation"] as const;

/** Nine required steps plus one optional step (Calendar) that never blocks completion. */
export function computeOnboardingChecklist(
  facts: OnboardingChecklistFacts,
): OnboardingChecklistItem[] {
  const hunter = facts.hunterName?.trim() ?? "";
  return [
    {
      key: "theme",
      label: `Set your ${facts.year} theme`,
      href: "/vision",
      done: facts.theme.trim().length > 0,
    },
    {
      key: "goal",
      label: "Add a yearly goal",
      href: "/goals",
      done: facts.yearlyGoals > 0,
    },
    {
      key: "tracker",
      label: "Create a tracker",
      href: "/hobbies",
      done: facts.nonSeededTrackers > 0,
    },
    {
      key: "budget",
      label: "Set a budget",
      href: "/finance/budgets",
      done: facts.budgets > 0,
    },
    {
      key: "account",
      label: "Add an account",
      href: "/finance/accounts",
      done: facts.accounts > 0,
    },
    {
      key: "expense",
      label: "Log your first expense",
      href: "/finance/transactions",
      done: facts.expenses > 0,
    },
    {
      key: "activity",
      label: "Log a workout or tracker entry",
      href: "/hobbies",
      done: facts.workoutsOrTrackerEntries > 0,
    },
    {
      key: "task",
      label: "Complete your first task",
      href: "/tasks",
      done: facts.completedTasks > 0,
    },
    ...(facts.hunterEnabled === false
      ? []
      : [
          {
            key: "hunter",
            label: "Name your Hunter",
            href: "/gym",
            done: Boolean(hunter && hunter !== "Hunter"),
          },
        ]),
    {
      key: "calendar",
      label: "Connect Calendar",
      href: "/settings/integrations",
      done: facts.calendarConnected,
      optional: true,
    },
  ];
}

export function requiredChecklistItems(
  items: OnboardingChecklistItem[],
): OnboardingChecklistItem[] {
  return items.filter((item) => !item.optional);
}

export function checklistProgress(items: OnboardingChecklistItem[]): {
  done: number;
  total: number;
  complete: boolean;
} {
  const required = requiredChecklistItems(items);
  const done = required.filter((item) => item.done).length;
  return { done, total: required.length, complete: required.length > 0 && done === required.length };
}

/** Stable source ids for one-time XP awards, one per checklist item. */
export function checklistXpSourceId(itemKey: string): string {
  return `onboarding:${itemKey}`;
}
