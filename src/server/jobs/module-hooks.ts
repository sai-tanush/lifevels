import { addMonthsToMonth } from "@/lib/dates";
import { checkMonthBudgetXP, materializeRecurring } from "@/server/services/finance";
import { addHook } from "./hooks";

let registered = false;

/** Wires module jobs (recurring money, budget XP, gym quests) into the scheduler hook lists. */
export function registerModuleHooks(): void {
  if (registered) return;
  registered = true;

  addHook("dailyRollover", async ({ date }) => {
    await materializeRecurring(date);
  });

  addHook("dailyRollover", async ({ date }) => {
    // On the 1st, award XP if last month stayed within budget.
    if (date.endsWith("-01")) {
      await checkMonthBudgetXP(addMonthsToMonth(date.slice(0, 7), -1));
    }
  });
}
