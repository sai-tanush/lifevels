import {
  ALL_AGENT_SCOPES,
  type AgentScope,
  type RegisteredTool,
  toolAllowsScopes,
} from "../registry";
import {
  addTaskTool,
  completeTaskTool,
  listTasksTool,
  listTodayTool,
  rescheduleTaskTool,
} from "./tasks";
import { listHabitsTool, logHabitTool } from "./habits";
import { addJournalTool, addWinTool } from "./daily";
import {
  addExpenseTool,
  addIncomeTool,
  getMonthSummaryTool,
  listAccountsTool,
  listCategoriesTool,
} from "./finance";
import { listWorkoutsRecentTool, logWorkoutTool } from "./gym";
import { askUserTool, updateProposalTool } from "./chat";

/** The complete tool allowlist. Tests fail if anything outside it is registered. */
export const AGENT_TOOL_NAMES = [
  "list_today",
  "list_tasks",
  "add_task",
  "complete_task",
  "reschedule_task",
  "list_habits",
  "log_habit",
  "add_journal",
  "add_win",
  "list_accounts",
  "list_categories",
  "add_expense",
  "add_income",
  "get_month_summary",
  "list_workouts_recent",
  "log_workout",
  "ask_user",
  "update_proposal",
] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

/** Model-visible chat helpers. They are never exposed over /api/v1 or MCP. */
export const CHAT_ONLY_TOOL_NAMES = ["ask_user", "update_proposal"] as const;

const TOOLS: RegisteredTool[] = [
  listTodayTool,
  listTasksTool,
  addTaskTool,
  completeTaskTool,
  rescheduleTaskTool,
  listHabitsTool,
  logHabitTool,
  addJournalTool,
  addWinTool,
  listAccountsTool,
  listCategoriesTool,
  addExpenseTool,
  addIncomeTool,
  getMonthSummaryTool,
  listWorkoutsRecentTool,
  logWorkoutTool,
  askUserTool,
  updateProposalTool,
];

const registry = new Map<string, RegisteredTool>(TOOLS.map((tool) => [tool.name, tool]));

export function getTool(name: string): RegisteredTool | null {
  return registry.get(name) ?? null;
}

export function listTools(): RegisteredTool[] {
  return [...registry.values()];
}

export function listToolsForScopes(scopes: readonly string[]): RegisteredTool[] {
  return listTools()
    .filter((tool) => !tool.chatOnly)
    .filter((tool) => toolAllowsScopes(tool, scopes));
}

export { ALL_AGENT_SCOPES };
export type { AgentScope };
