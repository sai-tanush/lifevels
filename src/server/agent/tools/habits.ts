import { z } from "zod";
import { listTrackerLogsInRange, getTrackersOverview, listTrackersWithArea } from "@/server/services/trackers";
import { setTrackerLogValue } from "@/server/services/daily";
import { ToolError } from "../errors";
import { resolveAgentDate } from "../dates";
import { resolveNamed } from "../names";
import { defineTool } from "../registry";

const dateInput = z.string().trim().max(20);

export const listHabitsTool = defineTool<Record<string, never>>({
  name: "list_habits",
  description: "List active habits and today's check-ins.",
  scope: "habits:read",
  risk: "read",
  input: z.object({}).strict(),
  async run(_input, context) {
    const overview = await getTrackersOverview(context.today);
    return {
      result: {
        date: context.today,
        habits: overview
          .filter((tracker) => tracker.active)
          .map((tracker) => ({
            id: tracker.id,
            name: tracker.name,
            kind: tracker.kind,
            unit: tracker.unit,
            targetValue: tracker.targetValue,
            targetPeriod: tracker.targetPeriod,
            targetDirection: tracker.targetDirection,
            loggedToday: tracker.loggedToday,
            todayTotal: tracker.todayTotal,
            weekTotal: tracker.weekTotal,
            currentStreak: tracker.currentStreak,
          })),
      },
    };
  },
});

export const logHabitTool = defineTool<{
  habit: string;
  value?: number;
  date?: string | null;
}>({
  name: "log_habit",
  description: "Propose logging a habit by name (default today, value 1).",
  scope: "habits:write",
  risk: "write",
  input: z.object({
    habit: z.string().trim().min(1, "Name the habit.").max(100),
    value: z.number().min(0).max(100000).optional(),
    date: dateInput.nullish(),
  }),
  async preview(input, context) {
    const tracker = await resolveHabit(input.habit);
    const date = input.date ? resolveAgentDate(input.date, context, "date") : context.today;
    const value = input.value ?? 1;
    assertHabitValue(tracker.kind, value);
    return {
      title: `Log habit: ${tracker.name}`,
      lines: [
        `Habit: ${tracker.name}`,
        `Value: ${value}${tracker.unit ? ` ${tracker.unit}` : ""}`,
        `Date: ${date}`,
      ],
      risk: "write",
    };
  },
  async run(input, context) {
    const tracker = await resolveHabit(input.habit);
    const date = input.date ? resolveAgentDate(input.date, context, "date") : context.today;
    const value = input.value ?? 1;
    assertHabitValue(tracker.kind, value);
    const previousRows = await listTrackerLogsInRange(tracker.id, date, date);
    const previousValue = previousRows.length > 0 ? previousRows[previousRows.length - 1].value : null;
    await setTrackerLogValue(tracker.id, date, value);
    return {
      result: {
        trackerId: tracker.id,
        name: tracker.name,
        date,
        value,
        previousValue,
      },
      undo: { trackerId: tracker.id, date, previousValue },
    };
  },
  async undo(undoData) {
    const { trackerId, date, previousValue } = undoData as {
      trackerId: string;
      date: string;
      previousValue: number | null;
    };
    await setTrackerLogValue(trackerId, date, previousValue ?? 0);
  },
});

async function resolveHabit(query: string) {
  const trackers = (await listTrackersWithArea()).filter((tracker) => tracker.active);
  return resolveNamed(trackers, query, {
    field: "habit",
    getName: (tracker) => tracker.name,
    getId: (tracker) => tracker.id,
  });
}

function assertHabitValue(kind: string, value: number): void {
  if (kind === "bool" && value !== 0 && value !== 1) {
    throw new ToolError(
      "That is a yes/no habit (1 or 0). Ask the user whether they did it instead of using a number.",
    );
  }
}
