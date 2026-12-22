export const AGENT_AREAS = ["tasks", "habits", "money", "journal", "gym"] as const;
export const AGENT_ACCESS_LEVELS = ["read", "write"] as const;

export type AgentArea = (typeof AGENT_AREAS)[number];
export type AgentAccessLevel = (typeof AGENT_ACCESS_LEVELS)[number];
export type AgentScope = `${AgentArea}:${AgentAccessLevel}`;

export const AGENT_SCOPES: readonly AgentScope[] = AGENT_AREAS.flatMap((area) =>
  AGENT_ACCESS_LEVELS.map((access) => `${area}:${access}` as AgentScope),
);

export const AGENT_AREA_LABELS: Record<AgentArea, string> = {
  tasks: "Tasks",
  habits: "Habits",
  money: "Money",
  journal: "Journal",
  gym: "Gym",
};

export const AGENT_SCOPE_LABELS: Record<
  AgentScope,
  { area: string; access: string; description: string }
> = {
  "tasks:read": { area: "Tasks", access: "Read", description: "See tasks and today's plan." },
  "tasks:write": {
    area: "Tasks",
    access: "Write",
    description: "Add, complete and reschedule tasks (each change waits for your approval).",
  },
  "habits:read": { area: "Habits", access: "Read", description: "See habit status for today." },
  "habits:write": {
    area: "Habits",
    access: "Write",
    description: "Log a habit check-in (waits for your approval).",
  },
  "money:read": {
    area: "Money",
    access: "Read",
    description: "See accounts, categories and monthly totals.",
  },
  "money:write": {
    area: "Money",
    access: "Write",
    description: "Add expenses and income. Always needs your approval, never automatic.",
  },
  "journal:read": {
    area: "Journal",
    access: "Read",
    description: "See whether today's journal is written.",
  },
  "journal:write": {
    area: "Journal",
    access: "Write",
    description: "Append to today's journal and add wins (waits for your approval).",
  },
  "gym:read": { area: "Gym", access: "Read", description: "See recent workouts." },
  "gym:write": {
    area: "Gym",
    access: "Write",
    description: "Log a workout by exercise name (waits for your approval).",
  },
};

export function isAgentScope(value: string): value is AgentScope {
  return (AGENT_SCOPES as readonly string[]).includes(value);
}
