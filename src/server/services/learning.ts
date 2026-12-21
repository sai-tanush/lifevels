import { asc, desc, eq } from "drizzle-orm";
import type { AreaColor } from "@/lib/area-colors";
import { addDays, monthKeyPeriod, startOfISOWeek, yearOf } from "@/lib/dates";
import { getDb } from "@/server/db/context";
import {
  LEARNING_ITEM_TYPES,
  LEARNING_STATUSES,
  learningFields,
  learningItems,
  learningNotes,
  learningSessions,
  type LearningField,
  type LearningItem,
  type LearningNote,
  type LearningSession,
} from "@/server/db/schema";

export type LearningStatus = (typeof LEARNING_STATUSES)[number];
export type LearningItemType = (typeof LEARNING_ITEM_TYPES)[number];

export const LEARNING_ITEM_TYPE_OPTIONS = LEARNING_ITEM_TYPES;
export const LEARNING_STATUS_OPTIONS = LEARNING_STATUSES;

export type HeatDatum = { date: string; value: number };

export type LearningFieldWithStats = LearningField & {
  weekMinutes: number;
  monthMinutes: number;
  inProgressCount: number;
  completedCount: number;
  itemCount: number;
};

export type LearningItemWithField = LearningItem & {
  fieldName: string;
  fieldColor: AreaColor;
  fieldIcon: string;
};

export type LearningNoteWithField = LearningNote & {
  fieldName: string | null;
  fieldColor: AreaColor | null;
};

export type LearningOverview = {
  fields: LearningFieldWithStats[];
  inProgress: LearningItemWithField[];
  todayNotes: LearningNoteWithField[];
  recentNotes: LearningNoteWithField[];
  weekMinutes: number;
  monthMinutes: number;
};

export type LearningSessionWithItem = LearningSession & {
  itemTitle: string | null;
};

export type LearningMonthHours = {
  month: number;
  label: string;
  minutes: number;
  hours: number;
};

export type FieldDetail = {
  field: LearningField;
  items: LearningItem[];
  weekly: {
    weekMinutes: number;
    monthMinutes: number;
    yearMinutes: number;
    activeDays: number;
  };
  counts: {
    total: number;
    planned: number;
    inProgress: number;
    completed: number;
    dropped: number;
  };
  heatmap: HeatDatum[];
  monthly: LearningMonthHours[];
  recentSessions: LearningSessionWithItem[];
  year: number;
};

const MONTH_LABELS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

export const LEARNING_STATUS_LABELS: Record<LearningStatus, string> = {
  planned: "Planned",
  in_progress: "In progress",
  completed: "Done",
  dropped: "Dropped",
};

export const LEARNING_TYPE_LABELS: Record<LearningItemType, string> = {
  course: "Course",
  book: "Book",
  topic: "Topic",
  project: "Project",
};

export async function listLearningFields(): Promise<LearningField[]> {
  const db = await getDb();
  return db
    .select()
    .from(learningFields)
    .orderBy(asc(learningFields.sortOrder), asc(learningFields.name));
}

export async function listFieldItems(fieldId: string): Promise<LearningItem[]> {
  const db = await getDb();
  return db
    .select()
    .from(learningItems)
    .where(eq(learningItems.fieldId, fieldId))
    .orderBy(desc(learningItems.updatedAt), asc(learningItems.title));
}

export async function getFieldById(id: string): Promise<LearningField | null> {
  const db = await getDb();
  const [row] = await db.select().from(learningFields).where(eq(learningFields.id, id)).limit(1);
  return row ?? null;
}

function fieldMeta(
  fieldId: string | null,
  byId: Map<string, LearningField>,
): { fieldName: string | null; fieldColor: AreaColor | null; fieldIcon: string } {
  const field = fieldId ? byId.get(fieldId) : undefined;
  return {
    fieldName: field?.name ?? null,
    fieldColor: (field?.color ?? null) as AreaColor | null,
    fieldIcon: field?.icon ?? "book-open",
  };
}

export async function getLearningOverview(today: string): Promise<LearningOverview> {
  const db = await getDb();
  const week = { start: startOfISOWeek(today), end: addDays(startOfISOWeek(today), 6) };
  const month = monthKeyPeriod(today.slice(0, 7));
  const rangeStart = week.start < month.start ? week.start : month.start;
  const rangeEnd = week.end > month.end ? week.end : month.end;

  const [fields, items, sessions, notes] = await Promise.all([
    listLearningFields(),
    db
      .select()
      .from(learningItems)
      .orderBy(desc(learningItems.updatedAt), asc(learningItems.title)),
    db
      .select({
        fieldId: learningSessions.fieldId,
        itemId: learningSessions.itemId,
        date: learningSessions.date,
        minutes: learningSessions.minutes,
      })
      .from(learningSessions),
    db
      .select()
      .from(learningNotes)
      .orderBy(desc(learningNotes.date), desc(learningNotes.createdAt))
      .limit(40),
  ]);

  const itemsById = new Map(items.map((item) => [item.id, item]));
  const fieldsById = new Map(fields.map((field) => [field.id, field]));

  const weekByField = new Map<string, number>();
  const monthByField = new Map<string, number>();
  let weekMinutes = 0;
  let monthMinutes = 0;
  for (const session of sessions) {
    if (session.date < rangeStart || session.date > rangeEnd) continue;
    const fieldId =
      session.fieldId ?? (session.itemId ? itemsById.get(session.itemId)?.fieldId : null);
    if (!fieldId) continue;
    if (session.date >= week.start && session.date <= week.end) {
      weekMinutes += session.minutes;
      weekByField.set(fieldId, (weekByField.get(fieldId) ?? 0) + session.minutes);
    }
    if (session.date >= month.start && session.date <= month.end) {
      monthMinutes += session.minutes;
      monthByField.set(fieldId, (monthByField.get(fieldId) ?? 0) + session.minutes);
    }
  }

  const itemCountsByField = new Map<
    string,
    { total: number; inProgress: number; completed: number }
  >();
  for (const item of items) {
    const counts = itemCountsByField.get(item.fieldId) ?? {
      total: 0,
      inProgress: 0,
      completed: 0,
    };
    counts.total += 1;
    if (item.status === "in_progress") counts.inProgress += 1;
    if (item.status === "completed") counts.completed += 1;
    itemCountsByField.set(item.fieldId, counts);
  }

  const fieldsWithStats: LearningFieldWithStats[] = fields.map((field) => {
    const counts = itemCountsByField.get(field.id) ?? {
      total: 0,
      inProgress: 0,
      completed: 0,
    };
    return {
      ...field,
      weekMinutes: weekByField.get(field.id) ?? 0,
      monthMinutes: monthByField.get(field.id) ?? 0,
      inProgressCount: counts.inProgress,
      completedCount: counts.completed,
      itemCount: counts.total,
    };
  });

  const inProgress: LearningItemWithField[] = items
    .filter((item) => item.status === "in_progress")
    .map((item) => {
      const meta = fieldMeta(item.fieldId, fieldsById);
      return {
        ...item,
        fieldName: meta.fieldName ?? "",
        fieldColor: (meta.fieldColor ?? "blue") as AreaColor,
        fieldIcon: meta.fieldIcon,
      };
    });

  const notesWithField: LearningNoteWithField[] = notes.map((note) => {
    const meta = fieldMeta(note.fieldId, fieldsById);
    return { ...note, fieldName: meta.fieldName, fieldColor: meta.fieldColor };
  });

  return {
    fields: fieldsWithStats,
    inProgress,
    todayNotes: notesWithField.filter((note) => note.date === today),
    recentNotes: notesWithField.filter((note) => note.date !== today).slice(0, 12),
    weekMinutes,
    monthMinutes,
  };
}

export async function getFieldDetail(fieldId: string, today: string): Promise<FieldDetail | null> {
  const db = await getDb();
  const field = await getFieldById(fieldId);
  if (!field) return null;
  const year = yearOf(today);

  const [items, sessionRows] = await Promise.all([
    listFieldItems(fieldId),
    db
      .select({
        session: learningSessions,
        itemTitle: learningItems.title,
      })
      .from(learningSessions)
      .leftJoin(learningItems, eq(learningSessions.itemId, learningItems.id))
      .where(eq(learningSessions.fieldId, fieldId))
      .orderBy(desc(learningSessions.date), desc(learningSessions.createdAt)),
  ]);

  const sessions: LearningSessionWithItem[] = sessionRows.map((row) => ({
    ...row.session,
    itemTitle: row.itemTitle ?? null,
  }));

  const weekStart = startOfISOWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const month = monthKeyPeriod(today.slice(0, 7));
  let weekMinutes = 0;
  let monthMinutes = 0;
  let yearMinutes = 0;
  const heatByDate = new Map<string, number>();
  const monthMinutesByIdx = new Array<number>(12).fill(0);

  for (const session of sessions) {
    if (session.date >= weekStart && session.date <= weekEnd) weekMinutes += session.minutes;
    if (session.date >= month.start && session.date <= month.end) monthMinutes += session.minutes;
    if (yearOf(session.date) !== year) continue;
    yearMinutes += session.minutes;
    heatByDate.set(session.date, (heatByDate.get(session.date) ?? 0) + session.minutes);
    const monthIndex = Number(session.date.slice(5, 7)) - 1;
    if (monthIndex >= 0 && monthIndex < 12) monthMinutesByIdx[monthIndex] += session.minutes;
  }

  const heatmap: HeatDatum[] = Array.from(heatByDate.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, value]) => ({ date, value }));

  const monthly: LearningMonthHours[] = monthMinutesByIdx.map((minutes, index) => ({
    month: index + 1,
    label: MONTH_LABELS[index],
    minutes,
    hours: Math.round((minutes / 60) * 100) / 100,
  }));

  const counts = {
    total: items.length,
    planned: items.filter((item) => item.status === "planned").length,
    inProgress: items.filter((item) => item.status === "in_progress").length,
    completed: items.filter((item) => item.status === "completed").length,
    dropped: items.filter((item) => item.status === "dropped").length,
  };

  return {
    field,
    items,
    weekly: {
      weekMinutes,
      monthMinutes,
      yearMinutes,
      activeDays: heatByDate.size,
    },
    counts,
    heatmap,
    monthly,
    recentSessions: sessions,
    year,
  };
}

export function formatLearningHours(minutes: number): string {
  if (!(minutes > 0)) return "0 h";
  if (minutes < 1) return "<1 min";
  const rounded = Math.round(minutes);
  if (rounded < 60)
    return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(rounded)} min`;
  const hours = minutes / 60;
  return `${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(hours)} h`;
}

export async function listFieldOptions(): Promise<{ id: string; name: string }[]> {
  const rows = await listLearningFields();
  return rows.map((row) => ({ id: row.id, name: row.name }));
}
