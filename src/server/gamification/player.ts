import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { xpEvents } from "@/server/db/schema";
import { levelProgress, type Rank } from "./curve";
import { getStatAllocations, type StatMap } from "./hunterSettings";
import { combineStats, getStatBreakdown, pointsForGymLevel } from "./stats";
import type { XpModule } from "./award";

export type Player = {
  module: XpModule | "overall";
  level: number;
  rank: Rank;
  title: string;
  xpTotal: number;
  xpInto: number;
  xpNext: number;
  xpAtLevelStart: number;
  stats: StatMap;
  derivedStats: StatMap;
  allocatedStats: StatMap;
  availableStatPoints: number;
};

export async function getTotalXp(module?: XpModule): Promise<number> {
  const db = await getDb();
  const query = db
    .select({ total: sql<number>`coalesce(sum(${xpEvents.xp}), 0)` })
    .from(xpEvents);
  const row = module ? query.where(eq(xpEvents.module, module)).get() : query.get();
  return Number(row?.total ?? 0);
}

/** Overall player (all modules) or a module-scoped player such as "gym". */
export async function getPlayer(module?: XpModule): Promise<Player> {
  const xpTotal = await getTotalXp(module);
  const info = levelProgress(xpTotal);
  const breakdown = await getStatBreakdown();
  const allocated = await getStatAllocations();

  let availableStatPoints: number;
  if (module === "gym") {
    const spent = Object.values(allocated).reduce((sum, value) => sum + value, 0);
    availableStatPoints = Math.max(0, pointsForGymLevel(info.level) - spent);
  } else {
    const gymXp = await getTotalXp("gym");
    const gymLevel = levelProgress(gymXp).level;
    const spent = Object.values(allocated).reduce((sum, value) => sum + value, 0);
    availableStatPoints = Math.max(0, pointsForGymLevel(gymLevel) - spent);
  }

  return {
    module: module ?? "overall",
    level: info.level,
    rank: info.rank,
    title: info.title,
    xpTotal,
    xpInto: info.xpInto,
    xpNext: info.xpNext,
    xpAtLevelStart: info.xpAtLevelStart,
    stats: combineStats(breakdown.derived, allocated),
    derivedStats: breakdown.derived,
    allocatedStats: allocated,
    availableStatPoints,
  };
}

export async function getGymPlayer(): Promise<Player> {
  return getPlayer("gym");
}
