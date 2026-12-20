export const OPEN_SHORTCUTS_EVENT = "planner:open-shortcuts";
export const OPEN_NEW_TASK_EVENT = "planner:open-new-task";
export const FOCUS_QUICK_ADD_EVENT = "planner:focus-quick-add";

/** Two-key `g` navigation sequences, keyed by destination href. */
export const NAV_SHORTCUTS: Record<string, string[]> = {
  "/dashboard": ["g", "d"],
  "/daily": ["g", "t"],
  "/goals": ["g", "g"],
  "/tasks": ["g", "k"],
  "/finance": ["g", "f"],
  "/analytics": ["g", "a"],
  "/gym": ["g", "h"],
};

export const NAV_SHORTCUT_ROWS = [
  { label: "Dashboard", href: "/dashboard", keys: ["g", "d"] },
  { label: "Today", href: "/daily", keys: ["g", "t"] },
  { label: "Goals", href: "/goals", keys: ["g", "g"] },
  { label: "Tasks", href: "/tasks", keys: ["g", "k"] },
  { label: "Finance", href: "/finance", keys: ["g", "f"] },
  { label: "Analytics", href: "/analytics", keys: ["g", "a"] },
  { label: "Gym", href: "/gym", keys: ["g", "h"] },
];

export const ACTION_SHORTCUT_ROWS = [
  { label: "New task", keys: ["n"], note: "On task pages" },
  { label: "Search and commands", keys: ["⌘", "K"], note: "Or Ctrl K" },
  { label: "Keyboard shortcuts", keys: ["?"], note: "This sheet" },
];
