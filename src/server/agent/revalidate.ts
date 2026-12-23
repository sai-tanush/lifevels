import { revalidatePath } from "next/cache";

const PATHS_BY_AREA: Record<string, string[]> = {
  tasks: ["/tasks", "/today", "/dashboard", "/goals", "/calendar"],
  habits: ["/today", "/daily", "/hobbies", "/dashboard"],
  journal: ["/today", "/daily", "/dashboard"],
  money: ["/finance", "/finance/alerts", "/dashboard", "/analytics"],
  gym: ["/gym", "/gym/log", "/gym/records", "/dashboard"],
};

const AREA_BY_TOOL: Record<string, string[]> = {
  list_today: ["tasks", "habits", "journal", "money"],
  list_tasks: ["tasks"],
  add_task: ["tasks"],
  complete_task: ["tasks"],
  reschedule_task: ["tasks"],
  list_habits: ["habits"],
  log_habit: ["habits"],
  add_journal: ["journal"],
  add_win: ["journal"],
  list_accounts: ["money"],
  list_categories: ["money"],
  add_expense: ["money"],
  add_income: ["money"],
  get_month_summary: ["money"],
  list_workouts_recent: ["gym"],
  log_workout: ["gym"],
};

/** Best-effort revalidation after an applied or undone agent action. */
export function revalidateForTool(toolName: string | null): void {
  if (!toolName) return;
  const paths = new Set<string>(["/settings/agent"]);
  for (const area of AREA_BY_TOOL[toolName] ?? []) {
    for (const path of PATHS_BY_AREA[area] ?? []) paths.add(path);
  }
  for (const path of paths) {
    try {
      revalidatePath(path);
    } catch {
      // Outside a Next request scope (unit tests); nothing to revalidate.
    }
  }
}
