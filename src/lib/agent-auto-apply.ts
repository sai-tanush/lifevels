/** Tools the user may allow the in-app agent to apply without asking. Money tools are never listed. */
export const AGENT_AUTO_APPLY_TOOLS = [
  { name: "log_habit", label: "Log a habit", description: "Log a habit or tracker check-in." },
  { name: "add_win", label: "Add a win", description: "Add a win for today." },
  { name: "add_journal", label: "Append journal", description: "Append a paragraph to today's journal." },
  { name: "add_task", label: "Add a task", description: "Add a task with an optional due date." },
  { name: "complete_task", label: "Complete a task", description: "Mark a task as done." },
  { name: "reschedule_task", label: "Reschedule a task", description: "Change a task's due date." },
  { name: "log_workout", label: "Log a workout", description: "Log sets for an exercise." },
] as const;

export type AgentAutoApplyToolName = (typeof AGENT_AUTO_APPLY_TOOLS)[number]["name"];

export const AGENT_AUTO_APPLY_TOOL_NAMES: readonly AgentAutoApplyToolName[] =
  AGENT_AUTO_APPLY_TOOLS.map((tool) => tool.name);

/** Money tools that always ask first, shown locked in Settings and listed in docs. */
export const AGENT_ALWAYS_ASK_MONEY_TOOLS = [
  { name: "add_expense", label: "Add an expense" },
  { name: "add_income", label: "Add income" },
] as const;

export const AGENT_AUTO_APPLY_DEFAULT_CAP = 30;
export const AGENT_AUTO_APPLY_MAX_CAP = 500;

export const AGENT_AUTO_APPLY_KEYS = {
  enabled: "agent.auto_apply_enabled",
  tools: "agent.auto_apply_tools",
  dailyCap: "agent.auto_apply_daily_cap",
} as const;

export function isAgentAutoApplyToolName(value: string): value is AgentAutoApplyToolName {
  return (AGENT_AUTO_APPLY_TOOL_NAMES as readonly string[]).includes(value);
}

export function isMoneyToolName(value: string): boolean {
  return AGENT_ALWAYS_ASK_MONEY_TOOLS.some((tool) => tool.name === value);
}
