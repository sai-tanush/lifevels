/**
 * Closed vocabulary for admin activity capture.
 *
 * Only these action names may be recorded. There is deliberately no free-text
 * field for payloads or content anywhere in the activity store.
 */
export const ACTIVITY_ACTIONS = [
  "page.view",
  "task.created",
  "task.updated",
  "task.completed",
  "task.deleted",
  "goal.created",
  "goal.updated",
  "goal.completed",
  "goal.deleted",
  "habit.created",
  "habit.updated",
  "habit.checked",
  "habit.logged",
  "expense.logged",
  "income.logged",
  "transaction.updated",
  "transaction.deleted",
  "budget.updated",
  "savings.logged",
  "account.updated",
  "import.run",
  "journal.saved",
  "reflection.saved",
  "today.saved",
  "win.added",
  "win.deleted",
  "agent.chat",
  "agent.action",
  "gym.logged",
  "gym.workout.started",
  "body.logged",
  "body.targets.updated",
  "learning.logged",
  "learning.created",
  "learning.updated",
  "learning.deleted",
  "calendar.synced",
  "calendar.saved",
  "review.saved",
  "review.deleted",
  "settings.updated",
  "settings.account.updated",
  "settings.agent.updated",
] as const;

export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_AREAS = [
  "Dashboard",
  "Today",
  "Tasks",
  "Goals",
  "Habits",
  "Money",
  "Learning",
  "Body",
  "Gym",
  "Time Map",
  "Reviews",
  "Analytics",
  "Agent",
  "Settings",
  "Admin",
  "Onboarding",
  "Account",
  "Vision",
  "Other",
] as const;

export type ActivityArea = (typeof ACTIVITY_AREAS)[number];

type ActionMeta = {
  area: ActivityArea | null;
  phrase: string;
  label: string;
};

const ACTION_META: Record<ActivityAction, ActionMeta> = {
  "page.view": { area: null, phrase: "opened a page", label: "Page view" },
  "task.created": { area: "Tasks", phrase: "created a task", label: "Task created" },
  "task.updated": { area: "Tasks", phrase: "updated a task", label: "Task updated" },
  "task.completed": { area: "Tasks", phrase: "completed a task", label: "Task completed" },
  "task.deleted": { area: "Tasks", phrase: "deleted a task", label: "Task deleted" },
  "goal.created": { area: "Goals", phrase: "created a goal", label: "Goal created" },
  "goal.updated": { area: "Goals", phrase: "updated a goal", label: "Goal updated" },
  "goal.completed": { area: "Goals", phrase: "completed a goal", label: "Goal completed" },
  "goal.deleted": { area: "Goals", phrase: "deleted a goal", label: "Goal deleted" },
  "habit.created": { area: "Habits", phrase: "created a habit", label: "Habit created" },
  "habit.updated": { area: "Habits", phrase: "updated a habit", label: "Habit updated" },
  "habit.checked": { area: "Habits", phrase: "checked a habit", label: "Habit checked" },
  "habit.logged": { area: "Habits", phrase: "logged a habit", label: "Habit logged" },
  "expense.logged": { area: "Money", phrase: "logged an expense", label: "Expense logged" },
  "income.logged": { area: "Money", phrase: "logged income", label: "Income logged" },
  "transaction.updated": {
    area: "Money",
    phrase: "updated a transaction",
    label: "Transaction updated",
  },
  "transaction.deleted": {
    area: "Money",
    phrase: "deleted a transaction",
    label: "Transaction deleted",
  },
  "budget.updated": { area: "Money", phrase: "updated a budget", label: "Budget updated" },
  "savings.logged": {
    area: "Money",
    phrase: "added to savings",
    label: "Savings logged",
  },
  "account.updated": { area: "Money", phrase: "updated an account", label: "Account updated" },
  "import.run": { area: "Money", phrase: "ran an import", label: "Import run" },
  "journal.saved": { area: "Today", phrase: "saved a journal entry", label: "Journal saved" },
  "reflection.saved": {
    area: "Today",
    phrase: "saved a reflection",
    label: "Reflection saved",
  },
  "today.saved": { area: "Today", phrase: "updated today", label: "Today saved" },
  "win.added": { area: "Today", phrase: "added a win", label: "Win added" },
  "win.deleted": { area: "Today", phrase: "removed a win", label: "Win removed" },
  "agent.chat": { area: "Agent", phrase: "chatted with the assistant", label: "Agent chat" },
  "agent.action": { area: "Agent", phrase: "applied an assistant change", label: "Agent action" },
  "gym.logged": { area: "Gym", phrase: "logged a workout", label: "Workout logged" },
  "gym.workout.started": {
    area: "Gym",
    phrase: "started a workout",
    label: "Workout started",
  },
  "body.logged": { area: "Body", phrase: "logged body metrics", label: "Body metrics logged" },
  "body.targets.updated": {
    area: "Body",
    phrase: "updated body targets",
    label: "Body targets updated",
  },
  "learning.logged": {
    area: "Learning",
    phrase: "logged a study session",
    label: "Study session logged",
  },
  "learning.created": {
    area: "Learning",
    phrase: "added a learning item",
    label: "Learning item created",
  },
  "learning.updated": {
    area: "Learning",
    phrase: "updated a learning item",
    label: "Learning item updated",
  },
  "learning.deleted": {
    area: "Learning",
    phrase: "deleted a learning item",
    label: "Learning item deleted",
  },
  "calendar.synced": {
    area: "Time Map",
    phrase: "synced the calendar",
    label: "Calendar synced",
  },
  "calendar.saved": {
    area: "Time Map",
    phrase: "updated calendar settings",
    label: "Calendar settings saved",
  },
  "review.saved": { area: "Reviews", phrase: "saved a review", label: "Review saved" },
  "review.deleted": { area: "Reviews", phrase: "deleted a review", label: "Review deleted" },
  "settings.updated": {
    area: "Settings",
    phrase: "updated settings",
    label: "Settings updated",
  },
  "settings.account.updated": {
    area: "Settings",
    phrase: "updated account settings",
    label: "Account settings updated",
  },
  "settings.agent.updated": {
    area: "Settings",
    phrase: "updated assistant settings",
    label: "Agent settings updated",
  },
};

const ACTION_SET = new Set<string>(ACTIVITY_ACTIONS);
const AREA_SET = new Set<string>(ACTIVITY_AREAS);

export function isActivityAction(value: string): value is ActivityAction {
  return ACTION_SET.has(value);
}

export function isActivityArea(value: string): value is ActivityArea {
  return AREA_SET.has(value);
}

/** The fixed area a closed action belongs to (null for page views). */
export function areaForAction(action: ActivityAction): ActivityArea | null {
  return ACTION_META[action]?.area ?? null;
}

/** Human-safe feed phrase that never includes payload, amounts or titles. */
export function describeActivity(action: string, area: string): string {
  if (!isActivityAction(action)) return "performed an action";
  if (action === "page.view") {
    return isActivityArea(area) ? `opened ${area}` : "opened a page";
  }
  return ACTION_META[action].phrase;
}

export function actionLabel(action: string): string {
  return isActivityAction(action) ? ACTION_META[action].label : action;
}
