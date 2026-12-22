import { and, asc, desc, eq, inArray, lt, ne } from "drizzle-orm";
import type { ISODate } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import {
  dailyEntries,
  tasks,
  trackerLogs,
  trackers,
  wins,
  type DailyEntry,
  type Task,
  type Tracker,
  type TrackerLog,
  type Win,
} from "@/server/db/schema";
import { award } from "@/server/gamification/award";
import { sortTasks } from "./tasks";

export type HabitCheckin = {
  tracker: Tracker;
  log: TrackerLog | null;
};

export type DailyPageData = {
  date: ISODate;
  entry: DailyEntry | null;
  top3: string[];
  tasks: Task[];
  overdue: Task[];
  habits: HabitCheckin[];
  wins: Win[];
};

export async function getDailyPageData(date: ISODate): Promise<DailyPageData> {
  const db = await getDb();
  const [entryRows, taskRows, overdueRows, trackerRows, logRows, winRows] = await Promise.all([
    db.select().from(dailyEntries).where(eq(dailyEntries.date, date)).limit(1),
    db.select().from(tasks).where(eq(tasks.dueDate, date)),
    db
      .select()
      .from(tasks)
      .where(and(lt(tasks.dueDate, date), ne(tasks.status, "done"), ne(tasks.status, "cancelled"))),
    db
      .select()
      .from(trackers)
      .where(
        and(
          eq(trackers.active, true),
          eq(trackers.targetPeriod, "day"),
          inArray(trackers.kind, ["bool", "count"]),
        ),
      )
      .orderBy(asc(trackers.sortOrder), asc(trackers.name)),
    db.select().from(trackerLogs).where(eq(trackerLogs.date, date)),
    db.select().from(wins).where(eq(wins.date, date)).orderBy(desc(wins.createdAt)),
  ]);

  const entry = entryRows[0] ?? null;
  const top3 = Array.isArray(entry?.top3) ? entry.top3 : [];

  const latestLogByTracker = new Map<string, TrackerLog>();
  for (const log of logRows) {
    const existing = latestLogByTracker.get(log.trackerId);
    if (!existing || log.createdAt.getTime() > existing.createdAt.getTime()) {
      latestLogByTracker.set(log.trackerId, log);
    }
  }

  return {
    date,
    entry,
    top3,
    tasks: sortTasks(taskRows),
    overdue: sortTasks(overdueRows).slice(0, 5),
    habits: trackerRows.map((tracker) => ({
      tracker,
      log: latestLogByTracker.get(tracker.id) ?? null,
    })),
    wins: winRows,
  };
}

export type DailyEntryPatch = {
  top3?: string[];
  mood?: number | null;
  energy?: number | null;
  journal?: string | null;
};

export async function saveDailyEntry(date: ISODate, patch: DailyEntryPatch): Promise<void> {
  const db = await getDb();
  const values: Record<string, unknown> = { updatedAt: new Date() };
  if (patch.top3 !== undefined) {
    values.top3 = patch.top3
      .map((item) => item.trim())
      .filter((item) => item.length > 0)
      .slice(0, 3);
  }
  if (patch.mood !== undefined) values.mood = patch.mood;
  if (patch.energy !== undefined) values.energy = patch.energy;
  if (patch.journal !== undefined) {
    const journal = patch.journal ?? "";
    values.journal = journal.trim() ? journal : null;
  }

  await db
    .insert(dailyEntries)
    .values({ date, ...values })
    .onConflictDoUpdate({ target: dailyEntries.date, set: values });
}

export async function addWin(date: ISODate, text: string, areaId?: string | null): Promise<Win> {
  const db = await getDb();
  const [row] = await db
    .insert(wins)
    .values({ date, text: text.trim(), areaId: areaId || null })
    .returning();
  await award({ module: "daily", sourceId: row.id, reason: "win.added" });
  return row;
}

export async function deleteWin(id: string): Promise<void> {
  const db = await getDb();
  await db.delete(wins).where(eq(wins.id, id));
}

export async function setTrackerLogValue(
  trackerId: string,
  date: ISODate,
  value: number,
): Promise<void> {
  const db = await getDb();
  const safeValue = Math.max(0, value);
  const [existing] = await db
    .select()
    .from(trackerLogs)
    .where(and(eq(trackerLogs.trackerId, trackerId), eq(trackerLogs.date, date)))
    .orderBy(desc(trackerLogs.createdAt))
    .limit(1);

  if (safeValue <= 0) {
    if (existing) {
      await db
        .delete(trackerLogs)
        .where(and(eq(trackerLogs.trackerId, trackerId), eq(trackerLogs.date, date)));
    }
    return;
  }

  if (existing) {
    await db.update(trackerLogs).set({ value: safeValue }).where(eq(trackerLogs.id, existing.id));
    return;
  }

  const [row] = await db
    .insert(trackerLogs)
    .values({ trackerId, date, value: safeValue })
    .returning();
  await award({ module: "hobbies", sourceId: row.id, reason: "tracker.log" });
}
