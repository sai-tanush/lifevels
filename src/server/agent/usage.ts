import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db/context";
import { agentUsage } from "@/server/db/schema";

export async function getAgentCallsToday(day: string): Promise<number> {
  const db = await getDb();
  const [row] = await db.select().from(agentUsage).where(eq(agentUsage.day, day)).limit(1);
  return row?.calls ?? 0;
}

/** Reserves one model call for today; returns false when the daily cap is reached. */
export async function reserveAgentModelCall(day: string, cap: number): Promise<boolean> {
  const db = await getDb();
  return db.transaction((tx) => {
    const [row] = tx.select().from(agentUsage).where(eq(agentUsage.day, day)).limit(1).all();
    const current = row?.calls ?? 0;
    if (current >= cap) return false;
    if (row) {
      tx.update(agentUsage)
        .set({ calls: current + 1 })
        .where(eq(agentUsage.day, day))
        .run();
    } else {
      tx.insert(agentUsage).values({ day, calls: 1 }).run();
    }
    return true;
  });
}

export async function resetAgentUsageForTests(): Promise<void> {
  const db = await getDb();
  await db.delete(agentUsage);
}

export async function incrementAgentCallsRaw(day: string, by = 1): Promise<void> {
  const db = await getDb();
  await db
    .insert(agentUsage)
    .values({ day, calls: by })
    .onConflictDoUpdate({
      target: agentUsage.day,
      set: { calls: sql`${agentUsage.calls} + ${by}` },
    });
}
