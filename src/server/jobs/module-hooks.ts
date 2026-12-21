import { addMonthsToMonth } from "@/lib/dates";
import { checkMonthBudgetXP, materializeRecurring } from "@/server/services/finance";
import { awardScreenTimeDayXP } from "@/server/services/trackers";
import { generateDailyQuest, resolveQuests } from "@/server/gamification/quests";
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

  addHook("dailyRollover", async ({ date }) => {
    await generateDailyQuest(date);
  });

  // 23:59: unfinished daily quests fail and trigger the Penalty Zone.
  addHook("dayEnd", async ({ date }) => {
    await resolveQuests(date);
  });

  // 23:59: staying within every logged screen-time limit earns focus XP.
  addHook("dayEnd", async ({ date }) => {
    await awardScreenTimeDayXP(date);
  });
}
