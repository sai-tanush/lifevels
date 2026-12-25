export const TOUR_IDS = ["dashboard", "daily", "goals", "finance", "gym"] as const;

export type TourId = (typeof TOUR_IDS)[number];

export type TourStep = {
  /** Value of the element's `data-tour` attribute. */
  target: string;
  title: string;
  description: string;
  side?: "top" | "right" | "bottom" | "left";
};

export type TourDefinition = {
  id: TourId;
  label: string;
  description: string;
  path: string;
  steps: TourStep[];
};

export const TOUR_DEFINITIONS: Record<TourId, TourDefinition> = {
  dashboard: {
    id: "dashboard",
    label: "Dashboard",
    description: "Today's plan, habits and year progress.",
    path: "/dashboard",
    steps: [
      {
        target: "dashboard-today",
        title: "This is today's plan",
        description: "Your top three priorities and the tasks due today.",
        side: "right",
      },
      {
        target: "dashboard-habits",
        title: "Log a win in one tap",
        description: "Tick off daily habits and check-ins as you go.",
        side: "left",
      },
      {
        target: "dashboard-year",
        title: "Your year at a glance",
        description: "See how far the year has come and what is left.",
        side: "bottom",
      },
      {
        target: "dashboard-goals",
        title: "Goals stay in view",
        description: "Open goals to plan the year, quarter or week.",
        side: "right",
      },
    ],
  },
  daily: {
    id: "daily",
    label: "Today",
    description: "Plan the day and log what happened.",
    path: "/daily",
    steps: [
      {
        target: "daily-top3",
        title: "Pick three things",
        description: "Three priorities worth doing today.",
        side: "bottom",
      },
      {
        target: "daily-quick-add",
        title: "Add anything quickly",
        description: "Log a task, win or expense without leaving the day.",
        side: "bottom",
      },
      {
        target: "daily-habits",
        title: "Daily check-ins",
        description: "Log habits and keep your streaks going.",
        side: "top",
      },
      {
        target: "daily-wins",
        title: "Log a win in one tap",
        description: "Capture something good, small or big.",
        side: "top",
      },
    ],
  },
  goals: {
    id: "goals",
    label: "Goals",
    description: "Yearly goals and the levels below them.",
    path: "/goals",
    steps: [
      {
        target: "goals-header",
        title: "Goals for the year",
        description: "Everything here belongs to the current planning year.",
        side: "bottom",
      },
      {
        target: "goals-add",
        title: "Add a goal",
        description: "Name it, pick a period and choose how progress is tracked.",
        side: "bottom",
      },
      {
        target: "goals-levels",
        title: "Break it down",
        description: "Switch between year, quarter, month and week goals.",
        side: "bottom",
      },
      {
        target: "goals-list",
        title: "Follow progress",
        description: "Open a goal to update it or see what sits under it.",
        side: "top",
      },
    ],
  },
  finance: {
    id: "finance",
    label: "Finance",
    description: "Money in, money out and where it sits.",
    path: "/finance",
    steps: [
      {
        target: "finance-nav",
        title: "Find your way around money",
        description: "Activity, accounts, investments, budgets and more.",
        side: "bottom",
      },
      {
        target: "finance-networth",
        title: "Accounts: where your money is",
        description: "Accounts, investments and card dues in one place.",
        side: "bottom",
      },
      {
        target: "finance-stats",
        title: "This month at a glance",
        description: "Income, spending, net saved and your savings rate.",
        side: "bottom",
      },
      {
        target: "finance-budgets",
        title: "Keep budgets in check",
        description: "See what is left in each category this month.",
        side: "top",
      },
    ],
  },
  gym: {
    id: "gym",
    label: "Gym",
    description: "The Hunter System: status, quests and workouts.",
    path: "/gym",
    steps: [
      {
        target: "gym-status",
        title: "Your hunter status",
        description: "Name, level, stats and how the week is going.",
        side: "right",
      },
      {
        target: "gym-quest",
        title: "Today's quest",
        description: "Clear it before midnight to protect your streak.",
        side: "left",
      },
      {
        target: "gym-log",
        title: "Log a workout",
        description: "Start from a template or an empty session.",
        side: "bottom",
      },
      {
        target: "gym-activity",
        title: "Recent workouts",
        description: "What you have done lately and the XP earned.",
        side: "left",
      },
    ],
  },
};

export function isTourId(value: string | null | undefined): value is TourId {
  return Boolean(value && (TOUR_IDS as readonly string[]).includes(value));
}

export function tourSeenKey(id: TourId): string {
  return `tour.${id}.seen`;
}

export function tourForPath(pathname: string | null | undefined): TourId | null {
  const path = (pathname ?? "").split("?")[0] ?? "";
  if (path === "/dashboard") return "dashboard";
  if (path === "/daily" || path.startsWith("/daily/")) return "daily";
  if (path === "/goals" || path.startsWith("/goals/")) return "goals";
  if (path === "/finance") return "finance";
  if (path === "/gym" || path.startsWith("/gym/")) return "gym";
  return null;
}

export function tourPathFor(id: TourId): string {
  return TOUR_DEFINITIONS[id].path;
}

export type AutoStartTourInput = {
  seen: boolean;
  /** `onboarding.status`, or null when unset. */
  status: string | null;
  /** True while the welcome wizard is active (or would be shown). */
  shouldShowWelcome: boolean;
  /** True when onboarding finished earlier in this browser session. */
  onboardingInSession?: boolean;
  /** ISO date (YYYY-MM-DD) of the last tour that auto-started, if any. */
  lastAutoDay?: string | null;
  /** Today's date (YYYY-MM-DD) in the app timezone. */
  today?: string;
};

/**
 * First-visit auto tours only run after the wizard, once per page and at most
 * one tour per day. Existing planners (status unset, no welcome) never get
 * auto tours, and nothing auto-starts in the session onboarding finished.
 */
export function canAutoStartTour(input: AutoStartTourInput): boolean {
  if (input.seen) return false;
  if (input.shouldShowWelcome) return false;
  if (input.onboardingInSession) return false;
  if (input.lastAutoDay && input.today && input.lastAutoDay === input.today) return false;
  return input.status === "completed";
}

export const TOUR_QUEUE_KEY = "planner:tour-queue";
export const START_TOUR_EVENT = "planner:start-tour";
export const TOUR_AUTO_DAY_KEY = "tour.auto.day";
export const ONBOARDING_SESSION_KEY = "planner:onboarding-finished";

/** Clears the per-tab onboarding marker so a different person sees tours again. */
export function clearOnboardingSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ONBOARDING_SESSION_KEY);
  } catch {
    // ignore unavailable storage
  }
}

export function parseTourQueue(raw: string | null | undefined): TourId[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is TourId => typeof item === "string" && isTourId(item));
  } catch {
    return [];
  }
}

export function nextTourInQueue(queue: TourId[], current: TourId): TourId | null {
  const index = queue.indexOf(current);
  if (index < 0) return queue[0] ?? null;
  return queue[index + 1] ?? null;
}
