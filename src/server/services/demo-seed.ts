import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "@/server/db/schema";
import type { QuestRequirement, TrackerLogMeta } from "@/server/db/schema";

type AppDatabase = BetterSQLite3Database<typeof schema>;

export type DemoSeedCounts = {
  year: number;
  tasks: number;
  wins: number;
  trackerLogs: number;
  bodyMetrics: number;
  dailyEntries: number;
  learningSessions: number;
  workouts: number;
  workoutSets: number;
  quests: number;
  xpEvents: number;
  transactions: number;
  transfers: number;
  valuations: number;
  budgets: number;
  savingsEntries: number;
  goals: number;
};

function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

function diffDays(to: string, from: string): number {
  const [ty, tm, td] = to.split("-").map(Number);
  const [fy, fm, fd] = from.split("-").map(Number);
  return Math.round(
    (Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000,
  );
}

function addMonths(month: string, count: number): string {
  const [y, m] = month.split("-").map(Number);
  const total = y * 12 + (m - 1) + count;
  return `${Math.floor(total / 12)}-${pad2((total % 12) + 1)}`;
}

function isoDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(date);
}

function middayTs(date: string): number {
  return new Date(`${date}T12:00:00+05:30`).getTime();
}

function pick<T>(rand: () => number, list: readonly T[]): T {
  return list[Math.floor(rand() * list.length)];
}

function randInt(rand: () => number, min: number, max: number): number {
  return Math.floor(rand() * (max - min + 1)) + min;
}

function roundTo(value: number, step: number): number {
  return Math.round(value / step) * step;
}

async function insertChunks<T>(
  rows: T[],
  insert: (chunk: T[]) => Promise<unknown>,
  chunkSize = 60,
): Promise<void> {
  for (let i = 0; i < rows.length; i += chunkSize) {
    await insert(rows.slice(i, i + chunkSize));
  }
}

const AREAS = [
  { name: "Health", icon: "heart-pulse", color: "green", description: "Body, sleep and energy." },
  { name: "Career", icon: "briefcase", color: "blue", description: "Work, craft and income." },
  { name: "Finance", icon: "wallet", color: "orange", description: "Spending, saving and investing." },
  { name: "Learning", icon: "book-open", color: "purple", description: "Courses, books and practice." },
  { name: "Hobbies", icon: "palette", color: "yellow", description: "Badminton, reading and play." },
  { name: "Relationships", icon: "users", color: "pink", description: "Family and friends." },
] as const;

const CATEGORIES = [
  { name: "Salary", type: "income", icon: "banknote", color: "green" },
  { name: "Freelance", type: "income", icon: "laptop", color: "blue" },
  { name: "Interest", type: "income", icon: "percent", color: "yellow" },
  { name: "Other", type: "income", icon: "circle", color: "gray" },
  { name: "Rent", type: "expense", icon: "home", color: "orange" },
  { name: "Food", type: "expense", icon: "utensils", color: "red" },
  { name: "Groceries", type: "expense", icon: "shopping-basket", color: "green" },
  { name: "Transport", type: "expense", icon: "car", color: "blue" },
  { name: "Shopping", type: "expense", icon: "shopping-bag", color: "pink" },
  { name: "Bills & Utilities", type: "expense", icon: "receipt", color: "yellow" },
  { name: "Subscriptions", type: "expense", icon: "repeat", color: "purple" },
  { name: "Health", type: "expense", icon: "heart-pulse", color: "red" },
  { name: "Education", type: "expense", icon: "graduation-cap", color: "blue" },
  { name: "Travel", type: "expense", icon: "plane", color: "orange" },
  { name: "Entertainment", type: "expense", icon: "clapperboard", color: "pink" },
  { name: "Investments/SIP", type: "expense", icon: "trending-up", color: "green" },
  { name: "Gifts", type: "expense", icon: "gift", color: "purple" },
  { name: "Other", type: "expense", icon: "circle", color: "gray" },
] as const;

const EXERCISES = [
  { name: "Bench Press", muscleGroup: "chest", stat: "STR", base: 55, step: 0.6, cap: 82.5 },
  { name: "Incline Dumbbell Press", muscleGroup: "chest", stat: "STR", base: 18, step: 0.25, cap: 28 },
  { name: "Push-ups", muscleGroup: "chest", stat: "STR", base: 0, step: 0, cap: 0 },
  { name: "Deadlift", muscleGroup: "back", stat: "STR", base: 95, step: 1.0, cap: 140 },
  { name: "Bent-over Row", muscleGroup: "back", stat: "STR", base: 45, step: 0.5, cap: 65 },
  { name: "Pull-ups", muscleGroup: "back", stat: "STR", base: 0, step: 0, cap: 0 },
  { name: "Lat Pulldown", muscleGroup: "back", stat: "STR", base: 40, step: 0.4, cap: 57.5 },
  { name: "Barbell Squat", muscleGroup: "legs", stat: "STR", base: 75, step: 0.8, cap: 115 },
  { name: "Leg Press", muscleGroup: "legs", stat: "STR", base: 110, step: 1.2, cap: 160 },
  { name: "Romanian Deadlift", muscleGroup: "legs", stat: "STR", base: 55, step: 0.5, cap: 78 },
  { name: "Overhead Press", muscleGroup: "shoulders", stat: "STR", base: 32.5, step: 0.35, cap: 48 },
  { name: "Lateral Raise", muscleGroup: "shoulders", stat: "STR", base: 7.5, step: 0.1, cap: 12 },
  { name: "Bicep Curls", muscleGroup: "arms", stat: "STR", base: 10, step: 0.15, cap: 16 },
  { name: "Tricep Pushdown", muscleGroup: "arms", stat: "STR", base: 22.5, step: 0.3, cap: 35 },
  { name: "Plank", muscleGroup: "core", stat: "END", base: 0, step: 0, cap: 0 },
  { name: "Sit-ups", muscleGroup: "core", stat: "END", base: 0, step: 0, cap: 0 },
  { name: "Running", muscleGroup: "cardio", stat: "END", base: 0, step: 0, cap: 0 },
  { name: "Cycling", muscleGroup: "cardio", stat: "END", base: 0, step: 0, cap: 0 },
  { name: "Burpees", muscleGroup: "full_body", stat: "END", base: 0, step: 0, cap: 0 },
  { name: "Stretching", muscleGroup: "mobility", stat: "VIT", base: 0, step: 0, cap: 0 },
] as const;

const QUEST_REQUIREMENTS: QuestRequirement[] = [
  { exercise: "Push-ups", target: 100, unit: "reps" },
  { exercise: "Sit-ups", target: 100, unit: "reps" },
  { exercise: "Squats", target: 100, unit: "reps" },
  { exercise: "Running", target: 5, unit: "km" },
];

const TASK_TITLES: Record<string, string[]> = {
  Health: ["Morning walk 30 min", "Meal prep for the week", "Book dentist appointment", "Sleep by 11pm", "Stretch for 10 minutes", "Refill supplements"],
  Career: ["Review sprint board", "Draft design doc", "Fix onboarding bug", "Prep 1:1 notes", "Ship billing fix", "Write release notes", "Refactor API client"],
  Finance: ["Review monthly budget", "Pay credit card bill", "Check SIP statement", "Log weekend receipts", "Rebalance emergency fund", "Cancel unused subscription"],
  Learning: ["Read 20 pages", "Finish system design chapter", "Practice SQL queries", "Watch ML lecture", "Write learning notes", "Build tiny project"],
  Hobbies: ["Book badminton court", "Restring racket", "Plan weekend ride", "Photo walk", "Try new recipe"],
  Relationships: ["Call parents", "Plan dinner with friends", "Reply to Rohan", "Birthday gift for Meera", "Weekend coffee catch-up"],
};

const WIN_TEXTS: Record<string, string[]> = {
  Health: ["Slept 8 hours without snoozing", "Hit a new plank record", "Walked 10k steps before lunch", "Ate home-cooked meals all day"],
  Career: ["Shipped the billing fix", "Got great feedback in review", "Mentored a new teammate", "Closed the open design question"],
  Finance: ["Stayed under the grocery budget", "Automated this month's SIP", "Skipped an impulse purchase", "Moved bonus to savings"],
  Learning: ["Finished the system design primer", "Explained caching to a friend", "Built a tiny RAG demo", "Completed an ML assignment"],
  Hobbies: ["Won three badminton games in a row", "Broke 100 pages in a week", "Tried a new court across town"],
  Relationships: ["Long call with family", "Surprised a friend with coffee", "Planned the December trip"],
};

const LEARNING_FIELDS = [
  { name: "AI/ML", icon: "brain", color: "purple" },
  { name: "System Design", icon: "code", color: "blue" },
  { name: "Books", icon: "book-open", color: "orange" },
  { name: "Finance & Econ", icon: "trending-up", color: "green" },
] as const;

const LEARNING_ITEMS = [
  { field: "AI/ML", type: "course", title: "Deep Learning Specialization", finishedDay: -320, status: "completed" },
  { field: "AI/ML", type: "book", title: "Designing Machine Learning Systems", finishedDay: -240, status: "completed" },
  { field: "AI/ML", type: "project", title: "RAG over personal notes", finishedDay: -150, status: "completed" },
  { field: "AI/ML", type: "course", title: "Transformers from scratch", finishedDay: null, status: "in_progress" },
  { field: "System Design", type: "book", title: "Designing Data-Intensive Applications", finishedDay: -280, status: "completed" },
  { field: "System Design", type: "topic", title: "Caching and CDNs", finishedDay: -190, status: "completed" },
  { field: "System Design", type: "project", title: "Rate limiter in Go", finishedDay: -70, status: "completed" },
  { field: "System Design", type: "topic", title: "Distributed consensus", finishedDay: null, status: "in_progress" },
  { field: "Books", type: "book", title: "The Psychology of Money", finishedDay: -300, status: "completed" },
  { field: "Books", type: "book", title: "Atomic Habits", finishedDay: -200, status: "completed" },
  { field: "Books", type: "book", title: "The Pragmatic Programmer", finishedDay: -95, status: "completed" },
  { field: "Books", type: "book", title: "Thinking, Fast and Slow", finishedDay: -25, status: "completed" },
  { field: "Books", type: "book", title: "The Almanack of Naval Ravikant", finishedDay: null, status: "in_progress" },
  { field: "Finance & Econ", type: "course", title: "Personal Finance Foundations", finishedDay: -230, status: "completed" },
  { field: "Finance & Econ", type: "topic", title: "Index funds and taxation", finishedDay: -130, status: "completed" },
  { field: "Finance & Econ", type: "topic", title: "Reading balance sheets", finishedDay: null, status: "in_progress" },
] as const;

export async function seedDemoData(
  db: AppDatabase,
  options: { days?: number } = {},
): Promise<DemoSeedCounts> {
  const rand = mulberry32(20270101);
  const today = isoDate(new Date());
  const year = Number(today.slice(0, 4));
  const yearStart = `${year}-01-01`;
  const yearEnd = `${year}-12-31`;
  const allDates: string[] = [];
  const historyStart =
    options.days && options.days > 0 ? addDays(today, -(options.days - 1)) : `${year - 1}-01-01`;
  for (let cursor = historyStart; cursor <= today; cursor = addDays(cursor, 1)) {
    allDates.push(cursor);
  }

  await db
    .insert(schema.areas)
    .values(AREAS.map((area, index) => ({ ...area, sortOrder: index + 1 })))
    .onConflictDoNothing();
  const areaRows = await db.select().from(schema.areas);
  const areaByName = new Map(areaRows.map((area) => [area.name, area]));

  await db
    .insert(schema.finCategories)
    .values(CATEGORIES.map((category, index) => ({ ...category, sortOrder: index + 1 })))
    .onConflictDoNothing();
  const categoryRows = await db.select().from(schema.finCategories);
  const categoryByName = new Map(categoryRows.map((category) => [`${category.type}:${category.name}`, category]));

  await db
    .insert(schema.exercises)
    .values(EXERCISES.map(({ name, muscleGroup, stat }) => ({ name, muscleGroup, stat })))
    .onConflictDoNothing();
  const exerciseRows = await db.select().from(schema.exercises);
  const exerciseByName = new Map(exerciseRows.map((exercise) => [exercise.name, exercise]));

  const trackerInputs = [
    { name: "Badminton", icon: "activity", areaId: areaByName.get("Hobbies")?.id ?? null, kind: "duration" as const, unit: "min", targetValue: 180, targetPeriod: "week" as const, sortOrder: 1 },
    { name: "Reading", icon: "book-open", areaId: areaByName.get("Learning")?.id ?? null, kind: "count" as const, unit: "pages", targetValue: 20, targetPeriod: "day" as const, sortOrder: 2 },
    { name: "Meditation", icon: "brain", areaId: areaByName.get("Health")?.id ?? null, kind: "bool" as const, unit: "", targetValue: 1, targetPeriod: "day" as const, sortOrder: 3 },
    { name: "Journaling", icon: "pen-line", areaId: areaByName.get("Health")?.id ?? null, kind: "bool" as const, unit: "", targetValue: 1, targetPeriod: "day" as const, sortOrder: 4 },
  ];
  await db.insert(schema.trackers).values(trackerInputs).onConflictDoNothing();
  const trackerRows = await db.select().from(schema.trackers);
  const trackerByName = new Map(trackerRows.map((tracker) => [tracker.name, tracker]));

  const existingTemplate = await db
    .select({ id: schema.questTemplates.id })
    .from(schema.questTemplates)
    .limit(1);
  if (existingTemplate.length === 0) {
    await db.insert(schema.questTemplates).values({
      kind: "daily",
      title: "Daily Quest",
      requirements: QUEST_REQUIREMENTS,
      rewardXp: 150,
      active: true,
      sortOrder: 1,
    });
  }
  await db
    .insert(schema.settings)
    .values([
      { key: "timezone", value: "Asia/Kolkata" },
      { key: "week_start", value: "1" },
      { key: "currency", value: "INR" },
      { key: "body.target.weight", value: "72" },
      { key: "body.target.body_fat", value: "17" },
      { key: "body.target.waist", value: "84" },
      { key: "body.target.sleep_hours", value: "7.5" },
      { key: "body.target.steps", value: "8000" },
    ])
    .onConflictDoNothing();

  await db.insert(schema.vision).values([
    { year, areaId: null, theme: "Build quietly, compound daily.", statement: "Small consistent reps across health, craft and money." },
    { year: year + 1, areaId: null, theme: "Compound, don't chase.", statement: "Keep the systems, raise the bar." },
  ]);

  await db
    .insert(schema.learningFields)
    .values(LEARNING_FIELDS.map((field, index) => ({ ...field, sortOrder: index + 1 })))
    .onConflictDoNothing();
  const learningFieldRows = await db.select().from(schema.learningFields);
  const fieldByName = new Map(learningFieldRows.map((field) => [field.name, field]));

  const itemRowsToInsert = LEARNING_ITEMS.map((item) => ({
    fieldId: fieldByName.get(item.field)?.id ?? learningFieldRows[0].id,
    type: item.type,
    title: item.title,
    status: item.status,
    progressPct: item.status === "completed" ? 100 : randInt(rand, 30, 70),
    startedAt: item.finishedDay != null ? addDays(today, item.finishedDay - randInt(rand, 20, 45)) : addDays(today, -40),
    finishedAt: item.finishedDay != null ? addDays(today, item.finishedDay) : null,
  }));
  const learningItemRows = await db.insert(schema.learningItems).values(itemRowsToInsert).returning();
  const savingsGoalSeed: Array<typeof schema.savingsGoals.$inferInsert> = [
    { id: crypto.randomUUID(), name: "Emergency Fund", targetPaise: 400000 * 100, deadline: `${year + 1}-03-31`, note: "Six months of expenses" },
    { id: crypto.randomUUID(), name: "Travel Fund", targetPaise: 120000 * 100, deadline: `${year + 1}-06-30`, note: "Japan trip" },
    { id: crypto.randomUUID(), name: "New Laptop", targetPaise: 200000 * 100, deadline: `${year + 1}-01-31`, note: "Replace ageing work machine" },
  ];
  await db.insert(schema.savingsGoals).values(savingsGoalSeed);

  const taskRows: Array<typeof schema.tasks.$inferInsert> = [];
  const winRows: Array<typeof schema.wins.$inferInsert> = [];
  const trackerLogRows: Array<typeof schema.trackerLogs.$inferInsert> = [];
  const bodyRows: Array<typeof schema.bodyMetrics.$inferInsert> = [];
  const dailyEntryRows: Array<typeof schema.dailyEntries.$inferInsert> = [];
  const learningSessionRows: Array<typeof schema.learningSessions.$inferInsert> = [];
  const learningNoteRows: Array<typeof schema.learningNotes.$inferInsert> = [];
  const workoutRows: Array<typeof schema.workouts.$inferInsert> = [];
  const workoutSetRows: Array<typeof schema.workoutSets.$inferInsert> = [];
  const questRows: Array<typeof schema.quests.$inferInsert> = [];
  const xpRows: Array<typeof schema.xpEvents.$inferInsert> = [];
  const txRows: Array<typeof schema.transactions.$inferInsert> = [];
  const budgetRows: Array<typeof schema.budgets.$inferInsert> = [];
  const savingsEntryRows: Array<typeof schema.savingsEntries.$inferInsert> = [];

  const addXp = (date: string, module: string, sourceId: string, reason: string, xp: number, stat?: "STR" | "AGI" | "VIT" | "END") => {
    xpRows.push({ ts: new Date(middayTs(date) + xpRows.length), module, sourceId, reason, xp, stat: stat ?? null });
  };

  for (let i = 0; i < allDates.length; i += 1) {
    const date = allDates[i];
    const [y, m, d] = date.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const progress = i / Math.max(1, allDates.length - 1);
    const daysAgo = diffDays(today, date);

    const isWorkoutDay = ([1, 3, 5, 6].includes(dow) && rand() < 0.82) || rand() < 0.08;
    const isBadmintonDay = ([2, 4, 0].includes(dow) && rand() < 0.58);
    const sleep = roundTo(6.4 + rand() * 1.7 + (isWorkoutDay ? 0.15 : 0), 0.1);
    const moodRaw =
      3.25 +
      (isWorkoutDay ? 0.85 : 0) +
      (sleep >= 7 ? 0.3 : -0.15) +
      (isBadmintonDay ? 0.2 : 0) +
      (rand() - 0.5) * 1.0;
    const mood = Math.max(1, Math.min(5, Math.round(moodRaw)));
    const energy = Math.max(
      1,
      Math.min(5, Math.round(3.0 + (isWorkoutDay ? 0.35 : 0) + (sleep >= 7 ? 0.3 : -0.1) + (rand() - 0.5))),
    );

    if (rand() < 0.88) {
      dailyEntryRows.push({
        date,
        top3: [
          pick(rand, TASK_TITLES.Health),
          pick(rand, TASK_TITLES.Career),
          pick(rand, TASK_TITLES.Learning),
        ],
        mood,
        energy,
        journal:
          rand() < 0.22
            ? pick(rand, [
                "Felt sharp today. The morning block was the best part.",
                "Busy day, but the workout reset my energy.",
                "Slow start. Better after a walk and a proper lunch.",
                "Good focus in the afternoon; kept the phone away.",
                "Tired but satisfied — shipped the thing I was avoiding.",
              ])
            : null,
      });
    }

    if (i % 2 === 0 || rand() < 0.2) {
      const weight = roundTo(82.4 - 9.6 * progress + Math.sin(i / 17) * 0.35 + (rand() - 0.5) * 0.25, 0.1);
      bodyRows.push({
        date,
        weight,
        bodyFat: i % 30 === 0 ? roundTo(24.2 - 6.3 * progress, 0.1) : null,
        waist: i % 30 === 5 ? roundTo(95 - 11 * progress, 0.5) : null,
        chest: i % 30 === 5 ? roundTo(97 + 4.5 * progress, 0.5) : null,
        arm: i % 30 === 5 ? roundTo(33 + 2.7 * progress, 0.1) : null,
        sleepHours: rand() < 0.85 ? sleep : null,
        steps: randInt(rand, 3500, 13500),
        note: null,
      });
    }

    const meditationDone = daysAgo <= 8 || rand() < 0.64 + progress * 0.12;
    if (meditationDone) {
      trackerLogRows.push({
        trackerId: trackerByName.get("Meditation")!.id,
        date,
        value: 1,
        note: null,
        meta: null,
      });
      addXp(date, "hobbies", `med:${date}`, "tracker.log", 10);
    }
    if (rand() < 0.52) {
      trackerLogRows.push({
        trackerId: trackerByName.get("Reading")!.id,
        date,
        value: randInt(rand, 10, 38),
        note: null,
        meta: null,
      });
      addXp(date, "hobbies", `read:${date}`, "tracker.log", 10);
    }
    if (rand() < 0.38) {
      trackerLogRows.push({
        trackerId: trackerByName.get("Journaling")!.id,
        date,
        value: 1,
        note: null,
        meta: null,
      });
      addXp(date, "hobbies", `journal:${date}`, "tracker.log", 10);
    }

    if (isBadmintonDay) {
      const matchesPlayed = randInt(rand, 2, 4);
      const winProb = 0.42 + progress * 0.28 + rand() * 0.12;
      let matchesWon = 0;
      for (let match = 0; match < matchesPlayed; match += 1) {
        if (rand() < winProb) matchesWon += 1;
      }
      matchesWon = Math.min(matchesPlayed, matchesWon);
      const meta: TrackerLogMeta = {
        matchesPlayed,
        matchesWon,
        intensity: randInt(rand, 3, 5),
      };
      trackerLogRows.push({
        trackerId: trackerByName.get("Badminton")!.id,
        date,
        value: randInt(rand, 60, 120),
        note: null,
        meta,
      });
      addXp(date, "hobbies", `badminton:${date}`, "tracker.log", 10);
    }

    if (isWorkoutDay) {
      const type = dow === 5 ? "cardio" : dow === 6 && rand() < 0.5 ? "mixed" : "strength";
      const durationMin = randInt(rand, 35, 75);
      const workoutId = crypto.randomUUID();
      const workoutXp = 60 + durationMin;
      workoutRows.push({
        id: workoutId,
        date,
        type,
        durationMin,
        notes: null,
        xpAwarded: workoutXp,
      });
      addXp(date, "gym", workoutId, "workout.finish", workoutXp, "STR");
      addXp(date, "gym", `${workoutId}:q`, "workout.volume", randInt(rand, 10, 30), "END");

      const strengthPools: Record<string, string[]> = {
        push: ["Bench Press", "Incline Dumbbell Press", "Overhead Press", "Lateral Raise", "Tricep Pushdown", "Push-ups"],
        pull: ["Deadlift", "Bent-over Row", "Pull-ups", "Lat Pulldown", "Bicep Curls"],
        legs: ["Barbell Squat", "Leg Press", "Romanian Deadlift", "Sit-ups", "Plank"],
      };
      const split = dow === 1 ? "push" : dow === 3 ? "pull" : "legs";
      const names =
        type === "cardio"
          ? ["Running", "Cycling", "Stretching", "Burpees"]
          : type === "mixed"
            ? ["Running", ...strengthPools[split].slice(0, 3)]
            : strengthPools[split];
      let setNo = 0;
      for (const name of names) {
        const exercise = exerciseByName.get(name);
        if (!exercise) continue;
        const config = EXERCISES.find((item) => item.name === name);
        const bodyweight = !config || config.base === 0;
        const sets = type === "cardio" ? 1 : randInt(rand, 3, 4);
        for (let s = 1; s <= sets; s += 1) {
          setNo += 1;
          if (name === "Running") {
            workoutSetRows.push({
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: null,
              weightKg: null,
              durationSec: randInt(rand, 900, 2400),
              distanceKm: roundTo(2.5 + progress * 3.5 + rand() * 1.5, 0.1),
            });
          } else if (name === "Plank") {
            workoutSetRows.push({
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: null,
              weightKg: null,
              durationSec: randInt(rand, 45, 90),
              distanceKm: null,
            });
          } else if (name === "Push-ups" || name === "Pull-ups" || name === "Sit-ups" || name === "Stretching" || name === "Burpees") {
            workoutSetRows.push({
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: randInt(rand, 8, 20),
              weightKg: null,
              durationSec: null,
              distanceKm: null,
            });
          } else {
            const weightKg = config
              ? roundTo(Math.min(config.cap, config.base + (config.cap - config.base) * progress + (rand() - 0.5) * 2), 2.5)
              : 0;
            workoutSetRows.push({
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: randInt(rand, 6, 12),
              weightKg: bodyweight ? null : weightKg,
              durationSec: null,
              distanceKm: null,
            });
          }
        }
      }
    }

    if (i >= 8) {
      const cleared = isWorkoutDay || (isBadmintonDay && rand() < 0.7) || rand() < 0.34;
      const status = date === today ? "active" : cleared ? "cleared" : "failed";
      questRows.push({
        date,
        kind: "daily",
        title: "Daily Quest",
        requirements: QUEST_REQUIREMENTS,
        status,
        rewardXp: 150,
        penaltyXp: 50,
        clearedAt: status === "cleared" ? new Date(middayTs(date) + 6 * 3600_000) : null,
      });
      if (status === "cleared") addXp(date, "gym", `quest:${date}`, "quest.cleared", 150, "END");
    }

    const studyChance = [1, 2, 4, 6].includes(dow) ? 0.72 : 0.22;
    if (rand() < studyChance) {
      const field = pick(rand, learningFieldRows);
      const fieldItems = learningItemRows.filter((item) => item.fieldId === field.id);
      const item = fieldItems.length > 0 && rand() < 0.7 ? pick(rand, fieldItems) : null;
      const minutes = randInt(rand, 30, 110);
      learningSessionRows.push({
        fieldId: field.id,
        itemId: item?.id ?? null,
        date,
        minutes,
        notes: rand() < 0.3 ? pick(rand, ["Took notes on the core idea.", "Revisited a tricky section.", "Built a small example to check understanding.", "Good focused session before breakfast."]) : null,
      });
      addXp(date, "learning", `study:${date}`, "learning.session", 10);
    }

    if (dow === 6 && rand() < 0.4) {
      learningNoteRows.push({
        date,
        fieldId: pick(rand, learningFieldRows).id,
        text: pick(rand, [
          "Caching is mostly about choosing what to forget.",
          "Compounding needs boring inputs and long time.",
          "If the explanation is fuzzy, the understanding is fuzzy.",
          "Small batches make feedback cheaper than big plans.",
        ]),
      });
    }

    if (dow >= 1 && dow <= 5) {
      const taskChance = dow === 2 ? 0.95 : dow === 3 ? 0.88 : 0.68;
      const count = rand() < taskChance ? randInt(rand, 1, 3) : 0;
      for (let t = 0; t < count; t += 1) {
        const areaName = pick(rand, AREAS).name;
        const title = pick(rand, TASK_TITLES[areaName]);
        taskRows.push({
          id: crypto.randomUUID(),
          title,
          description: null,
          goalId: null,
          areaId: areaByName.get(areaName)?.id ?? null,
          priority: pick(rand, ["low", "medium", "medium", "high"]) as "low" | "medium" | "high",
          dueDate: date,
          status: "done",
          doneAt: new Date(middayTs(date) + t * 1800_000 + randInt(rand, 0, 60) * 60_000),
          recurrenceRule: null,
          sortOrder: taskRows.length + 1,
        });
        addXp(date, "tasks", `task:${taskRows.length}`, "task.done", 10);
      }
    }

    if (rand() < 0.42) {
      const areaName = pick(rand, AREAS).name;
      winRows.push({
        date,
        text: pick(rand, WIN_TEXTS[areaName]),
        areaId: areaByName.get(areaName)?.id ?? null,
      });
      addXp(date, "daily", `win:${date}:${winRows.length}`, "win.added", 10);
    }

    if (rand() < 0.78) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 120, 780) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Food")?.id ?? null,
        account: pick(rand, ["UPI", "Card", "Cash"]),
        note: pick(rand, ["Breakfast", "Lunch", "Coffee", "Dinner", "Snacks", "Weekend meal"]),
        recurringId: null,
      });
      addXp(date, "finance", `txlog:${date}`, "finance.transaction_logged", 10);
    }
    if (dow === 6) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 1500, 3200) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Groceries")?.id ?? null,
        account: "UPI",
        note: "Weekly groceries",
        recurringId: null,
      });
    }
    if (dow >= 1 && dow <= 5 && rand() < 0.7) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 40, 260) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Transport")?.id ?? null,
        account: pick(rand, ["UPI", "Cash"]),
        note: pick(rand, ["Metro", "Auto", "Cab", "Fuel"]),
        recurringId: null,
      });
    }
    if (dow === 6 && rand() < 0.55) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 400, 1400) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Entertainment")?.id ?? null,
        account: "Card",
        note: pick(rand, ["Movie", "Board game night", "Concert", "Bookstore"]),
        recurringId: null,
      });
    }
    const currentMonthKey = today.slice(0, 7);
    if (date === `${currentMonthKey}-12`) {
      txRows.push({
        date,
        amountPaise: 9500 * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Shopping")?.id ?? null,
        account: "Card",
        note: "Noise-cancelling headphones",
        recurringId: null,
      });
    } else if (rand() < 0.085) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 600, 3800) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Shopping")?.id ?? null,
        account: "Card",
        note: pick(rand, ["Clothes", "Home item", "Gift", "Shoes"]),
        recurringId: null,
      });
    }
    if (rand() < 0.04) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 500, 2500) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Health")?.id ?? null,
        account: "UPI",
        note: pick(rand, ["Pharmacy", "Physio session", "Vitamins"]),
        recurringId: null,
      });
    }
    if (d === 1) {
      txRows.push({
        date,
        amountPaise: 160000 * 100,
        type: "income",
        categoryId: categoryByName.get("income:Salary")?.id ?? null,
        account: "Bank",
        note: "Monthly salary",
        recurringId: null,
      });
    }
    if (d === 3) {
      txRows.push({
        date,
        amountPaise: 28000 * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Rent")?.id ?? null,
        account: "Bank",
        note: "House rent",
        recurringId: null,
      });
    }
    if (d === 5) {
      txRows.push({
        date,
        amountPaise: 25000 * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Investments/SIP")?.id ?? null,
        account: "Bank",
        note: "Monthly index SIP",
        recurringId: null,
      });
    }
    if (d === 7) {
      txRows.push({
        date,
        amountPaise: 999 * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Subscriptions")?.id ?? null,
        account: "Card",
        note: "Music + cloud storage",
        recurringId: null,
      });
    }
    if (d === 10) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 1900, 4200) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Bills & Utilities")?.id ?? null,
        account: "UPI",
        note: "Electricity and internet",
        recurringId: null,
      });
    }
    if (d === 18 && rand() < 0.65) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 18000, 45000) * 100,
        type: "income",
        categoryId: categoryByName.get("income:Freelance")?.id ?? null,
        account: "Bank",
        note: "Design retainer",
        recurringId: null,
      });
    }
    if (d === 25 && ([3, 6, 9, 12].includes(m))) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 900, 2200) * 100,
        type: "income",
        categoryId: categoryByName.get("income:Interest")?.id ?? null,
        account: "Bank",
        note: "Savings interest",
        recurringId: null,
      });
    }
    if (d === 21 && [2, 5, 8, 11].includes(m)) {
      txRows.push({
        date,
        amountPaise: randInt(rand, 5000, 12000) * 100,
        type: "expense",
        categoryId: categoryByName.get("expense:Travel")?.id ?? null,
        account: "Card",
        note: "Weekend trip",
        recurringId: null,
      });
    }
    if (
      date >= yearStart &&
      ((d === 28 && date <= today) || (d === 15 && date.slice(0, 7) === today.slice(0, 7)))
    ) {
      const entries: Array<[string, number]> = [
        ["Emergency Fund", 20000],
        ["Travel Fund", 5000],
        ["New Laptop", 12000],
      ];
      for (const [name, amount] of entries) {
        const goal = savingsGoalSeed.find((row) => row.name === name);
        if (!goal?.id) continue;
        savingsEntryRows.push({
          goalId: goal.id,
          date,
          amountPaise: amount * 100,
          note: "Monthly transfer",
        });
      }
    }
  }

  const months: string[] = [];
  for (let m = 1; m <= Number(today.slice(5, 7)); m += 1) months.push(`${year}-${pad2(m)}`);
  const budgetLimits: Array<[string, number]> = [
    ["Food", 12000],
    ["Rent", 30000],
    ["Groceries", 11000],
    ["Transport", 5000],
    ["Shopping", 6000],
    ["Bills & Utilities", 4000],
    ["Subscriptions", 1500],
    ["Health", 3000],
    ["Travel", 8000],
    ["Entertainment", 3000],
  ];
  for (const month of months) {
    for (const [name, limit] of budgetLimits) {
      const category = categoryByName.get(`expense:${name}`);
      if (!category) continue;
      budgetRows.push({ categoryId: category.id, month, limitPaise: limit * 100 });
    }
  }
  const openTasks: Array<typeof schema.tasks.$inferInsert> = [
    { id: crypto.randomUUID(), title: "Plan Q1 2027 goals", areaId: areaByName.get("Career")?.id ?? null, priority: "high", dueDate: today, status: "todo", sortOrder: 1 },
    { id: crypto.randomUUID(), title: "Book badminton court for Sunday", areaId: areaByName.get("Hobbies")?.id ?? null, priority: "medium", dueDate: today, status: "in_progress", sortOrder: 2 },
    { id: crypto.randomUUID(), title: "Review December budget", areaId: areaByName.get("Finance")?.id ?? null, priority: "medium", dueDate: today, status: "todo", sortOrder: 3 },
    { id: crypto.randomUUID(), title: "Renew gym membership", areaId: areaByName.get("Health")?.id ?? null, priority: "low", dueDate: addDays(today, 3), status: "todo", sortOrder: 4 },
    { id: crypto.randomUUID(), title: "Finish system design notes", areaId: areaByName.get("Learning")?.id ?? null, priority: "medium", dueDate: addDays(today, 5), status: "todo", sortOrder: 5 },
    { id: crypto.randomUUID(), title: "Call family this weekend", areaId: areaByName.get("Relationships")?.id ?? null, priority: "medium", dueDate: addDays(today, 2), status: "todo", sortOrder: 6 },
  ];

  const yearGoals: Array<typeof schema.goals.$inferInsert> = [
    { title: "Train 160 times", areaId: areaByName.get("Health")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 160, unit: "sessions", metricSource: "gym.sessions.count", manualProgress: 0, sortOrder: 1 },
    { title: "Reach 72 kg", areaId: areaByName.get("Health")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 72, unit: "kg", metricSource: "body.weight.latest", manualProgress: 0, sortOrder: 2 },
    { title: "Publish 12 essays", areaId: areaByName.get("Career")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 12, unit: "essays", metricSource: null, manualProgress: 58, sortOrder: 3 },
    { title: "Ship 4 major projects", areaId: areaByName.get("Career")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 4, unit: "projects", metricSource: null, manualProgress: 75, sortOrder: 4 },
    { title: "Save ₹5,00,000", areaId: areaByName.get("Finance")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 500000, unit: "₹", metricSource: "finance.savings.total", manualProgress: 0, sortOrder: 5 },
    { title: "Study 300 hours", areaId: areaByName.get("Learning")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 300, unit: "hours", metricSource: "learning.hours.sum", manualProgress: 0, sortOrder: 6 },
    { title: "Play 70 badminton sessions", areaId: areaByName.get("Hobbies")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "completed", targetValue: 70, unit: "sessions", metricSource: `tracker.${trackerByName.get("Badminton")?.id}.count`, manualProgress: 0, sortOrder: 7 },
    { title: "Plan 2 trips with friends", areaId: areaByName.get("Relationships")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 2, unit: "trips", metricSource: null, manualProgress: 45, sortOrder: 8 },
    { title: "Monthly family call", areaId: areaByName.get("Relationships")?.id ?? null, level: "year", periodStart: yearStart, periodEnd: yearEnd, status: "active", targetValue: 12, unit: "calls", metricSource: null, manualProgress: 92, sortOrder: 9 },
  ];
  const nextYearGoals: Array<typeof schema.goals.$inferInsert> = [
    { title: "Stay consistent with training", areaId: areaByName.get("Health")?.id ?? null, level: "year", periodStart: `${year + 1}-01-01`, periodEnd: `${year + 1}-12-31`, status: "active", targetValue: 180, unit: "sessions", metricSource: "gym.sessions.count", manualProgress: 0, sortOrder: 1 },
    { title: "Grow into a senior craft role", areaId: areaByName.get("Career")?.id ?? null, level: "year", periodStart: `${year + 1}-01-01`, periodEnd: `${year + 1}-12-31`, status: "active", targetValue: 3, unit: "milestones", metricSource: null, manualProgress: 5, sortOrder: 2 },
    { title: "Invest ₹6,00,000", areaId: areaByName.get("Finance")?.id ?? null, level: "year", periodStart: `${year + 1}-01-01`, periodEnd: `${year + 1}-12-31`, status: "active", targetValue: 600000, unit: "₹", metricSource: "finance.savings.total", manualProgress: 0, sortOrder: 3 },
    { title: "Read 18 books", areaId: areaByName.get("Learning")?.id ?? null, level: "year", periodStart: `${year + 1}-01-01`, periodEnd: `${year + 1}-12-31`, status: "active", targetValue: 18, unit: "books", metricSource: null, manualProgress: 0, sortOrder: 4 },
    { title: "Play badminton twice a week", areaId: areaByName.get("Hobbies")?.id ?? null, level: "year", periodStart: `${year + 1}-01-01`, periodEnd: `${year + 1}-12-31`, status: "active", targetValue: 96, unit: "sessions", metricSource: null, manualProgress: 0, sortOrder: 5 },
    { title: "Be present with people", areaId: areaByName.get("Relationships")?.id ?? null, level: "year", periodStart: `${year + 1}-01-01`, periodEnd: `${year + 1}-12-31`, status: "active", targetValue: 24, unit: "meetups", metricSource: null, manualProgress: 0, sortOrder: 6 },
  ];

  const prRows: Array<typeof schema.personalRecords.$inferInsert> = [
    { exerciseId: exerciseByName.get("Bench Press")!.id, metric: "weight", value: 82.5, date: addDays(today, -18) },
    { exerciseId: exerciseByName.get("Bench Press")!.id, metric: "reps", value: 8, date: addDays(today, -18) },
    { exerciseId: exerciseByName.get("Deadlift")!.id, metric: "weight", value: 140, date: addDays(today, -60) },
    { exerciseId: exerciseByName.get("Barbell Squat")!.id, metric: "weight", value: 115, date: addDays(today, -95) },
    { exerciseId: exerciseByName.get("Pull-ups")!.id, metric: "reps", value: 18, date: addDays(today, -130) },
    { exerciseId: exerciseByName.get("Overhead Press")!.id, metric: "weight", value: 47.5, date: addDays(today, -75) },
    { exerciseId: exerciseByName.get("Running")!.id, metric: "distance", value: 10, date: addDays(today, -45) },
    { exerciseId: exerciseByName.get("Plank")!.id, metric: "duration", value: 180, date: addDays(today, -32) },
    { exerciseId: exerciseByName.get("Bent-over Row")!.id, metric: "weight", value: 65, date: addDays(today, -20) },
  ];

  await insertChunks(taskRows, (chunk) => db.insert(schema.tasks).values(chunk), 80);
  await insertChunks(openTasks, (chunk) => db.insert(schema.tasks).values(chunk), 40);
  await insertChunks(winRows, (chunk) => db.insert(schema.wins).values(chunk), 100);
  await insertChunks(trackerLogRows, (chunk) => db.insert(schema.trackerLogs).values(chunk), 100);
  await insertChunks(bodyRows, (chunk) => db.insert(schema.bodyMetrics).values(chunk), 40);
  await insertChunks(dailyEntryRows, (chunk) => db.insert(schema.dailyEntries).values(chunk), 80);
  await insertChunks(learningSessionRows, (chunk) => db.insert(schema.learningSessions).values(chunk), 100);
  await insertChunks(learningNoteRows, (chunk) => db.insert(schema.learningNotes).values(chunk), 80);
  await insertChunks(workoutRows, (chunk) => db.insert(schema.workouts).values(chunk), 60);
  await insertChunks(workoutSetRows, (chunk) => db.insert(schema.workoutSets).values(chunk), 80);
  await insertChunks(questRows, (chunk) => db.insert(schema.quests).values(chunk), 80);
  await insertChunks(xpRows, (chunk) => db.insert(schema.xpEvents).values(chunk), 120);
  // Accounts, a friends-group part, transfers and investments.
  const ledgerStart = `${year - 1}-01-01`;
  const [hdfc, sbi, card, cash] = await db
    .insert(schema.finAccounts)
    .values([
      { name: "HDFC Savings", type: "savings", institution: "HDFC Bank", openingBalancePaise: 240000 * 100, openingDate: ledgerStart, color: "blue", sortOrder: 1 },
      { name: "SBI Savings", type: "savings", institution: "State Bank of India", openingBalancePaise: 320000 * 100, openingDate: ledgerStart, color: "purple", sortOrder: 2 },
      { name: "Amex Card", type: "credit_card", institution: "American Express", openingBalancePaise: 0, openingDate: ledgerStart, color: "green", sortOrder: 3 },
      { name: "Cash", type: "cash", institution: null, openingBalancePaise: 6000 * 100, openingDate: ledgerStart, color: "yellow", sortOrder: 4 },
    ])
    .returning();
  const [friendsPocket] = await db
    .insert(schema.finPockets)
    .values([
      { accountId: hdfc.id, name: "Friends Goa trip", ownership: "others", openingPaise: 42000 * 100, note: "Group money for the March trip", sortOrder: 1 },
      { accountId: hdfc.id, name: "Emergency fund", ownership: "mine", openingPaise: 100000 * 100, sortOrder: 2 },
    ])
    .returning();
  const accountForLabel: Record<string, typeof hdfc> = { Bank: hdfc, UPI: hdfc, Card: card, Cash: cash };
  const sipDates: string[] = [];
  const cardSpend = new Map<string, number>();
  const cashSpend = new Map<string, number>();
  for (let i = txRows.length - 1; i >= 0; i -= 1) {
    const row = txRows[i];
    if (row.note === "Monthly index SIP") {
      sipDates.push(row.date);
      txRows.splice(i, 1);
      continue;
    }
    const account = accountForLabel[row.account ?? ""] ?? hdfc;
    row.accountId = account.id;
    row.account = account.name;
    const month = row.date.slice(0, 7);
    if (row.type === "expense" && account === card) cardSpend.set(month, (cardSpend.get(month) ?? 0) + row.amountPaise);
    if (row.type === "expense" && account === cash) cashSpend.set(month, (cashSpend.get(month) ?? 0) + row.amountPaise);
  }
  const groupSpends = [
    { daysAgo: 24, amount: 12000, note: "Goa villa advance" },
    { daysAgo: 9, amount: 3600, note: "Group dinner" },
  ];
  for (const spend of groupSpends) {
    txRows.push({
      date: addDays(today, -spend.daysAgo),
      amountPaise: spend.amount * 100,
      type: "expense",
      categoryId: categoryByName.get("expense:Travel")?.id ?? null,
      account: hdfc.name,
      accountId: hdfc.id,
      pocketId: friendsPocket.id,
      note: spend.note,
      recurringId: null,
    });
  }

  const transferRows: Array<typeof schema.finTransfers.$inferInsert> = [];
  // Pay last month's card bill and refill cash from HDFC on the 10th.
  for (const [month, total] of cardSpend) {
    const payDate = `${addMonths(month, 1)}-10`;
    if (payDate <= today) transferRows.push({ date: payDate, amountPaise: total, fromAccountId: hdfc.id, toAccountId: card.id, note: "Card bill" });
  }
  for (const [month, total] of cashSpend) {
    const date = `${addMonths(month, 1)}-02`;
    if (date <= today) transferRows.push({ date, amountPaise: roundTo(total, 50000), fromAccountId: hdfc.id, toAccountId: cash.id, note: "ATM withdrawal" });
  }
  for (let m = 0; m < 24; m += 1) {
    const date = `${addMonths(`${year - 1}-01`, m)}-15`;
    if (date <= today) transferRows.push({ date, amountPaise: 25000 * 100, fromAccountId: hdfc.id, toAccountId: sbi.id, note: "Monthly move to SBI" });
  }

  const holdings = await db
    .insert(schema.invHoldings)
    .values([
      { name: "Nifty 50 index fund", type: "mutual_fund", platform: "Groww", startDate: ledgerStart, sortOrder: 1 },
      { name: "Parag Parikh Flexi Cap", type: "mutual_fund", platform: "Groww", startDate: `${year - 1}-04-01`, sortOrder: 2 },
      { name: "Zerodha stocks", type: "stock", platform: "Zerodha", startDate: `${year - 1}-02-15`, sortOrder: 3 },
      { name: "HDFC fixed deposit", type: "fd", platform: "HDFC Bank", startDate: `${year - 1}-06-01`, sortOrder: 4 },
      { name: "PPF", type: "ppf", platform: "SBI", startDate: `${year - 2}-04-01`, sortOrder: 5 },
      { name: "Sovereign gold bond", type: "gold", platform: "RBI", startDate: `${year - 1}-09-12`, sortOrder: 6 },
    ])
    .returning();
  const [nifty, flexi, stocks, fd, ppf, gold] = holdings;
  const [sipRule] = await db
    .insert(schema.recurringTransactions)
    .values({
      name: "Nifty 50 SIP",
      type: "expense",
      amountPaise: 25000 * 100,
      frequency: "monthly",
      dayOfMonth: 5,
      startDate: ledgerStart,
      account: hdfc.name,
      accountId: hdfc.id,
      holdingId: nifty.id,
      note: "Monthly index SIP",
      active: true,
      lastRunDate: sipDates.sort().at(-1) ?? null,
    })
    .returning();
  for (const date of sipDates) {
    transferRows.push({ date, amountPaise: 25000 * 100, fromAccountId: hdfc.id, toHoldingId: nifty.id, note: "Monthly index SIP", recurringId: sipRule.id });
  }
  for (let m = 3; m <= 24; m += 1) {
    const date = `${addMonths(`${year - 1}-01`, m)}-08`;
    if (date <= today) transferRows.push({ date, amountPaise: 10000 * 100, fromAccountId: hdfc.id, toHoldingId: flexi.id, note: "Flexi cap SIP" });
  }
  transferRows.push(
    { date: `${year - 1}-02-15`, amountPaise: 60000 * 100, fromAccountId: hdfc.id, toHoldingId: stocks.id, note: "Bought stocks" },
    { date: addDays(today, -70), amountPaise: 25000 * 100, fromAccountId: hdfc.id, toHoldingId: stocks.id, note: "Added to stocks" },
    { date: `${year - 1}-06-01`, amountPaise: 100000 * 100, fromAccountId: sbi.id, toHoldingId: fd.id, note: "1-year FD" },
    { date: `${year - 2}-04-01`, amountPaise: 150000 * 100, toHoldingId: ppf.id, note: "Already invested" },
    { date: `${year - 1}-04-05`, amountPaise: 150000 * 100, fromAccountId: sbi.id, toHoldingId: ppf.id, note: "Yearly PPF" },
    { date: `${year - 1}-09-12`, amountPaise: 50000 * 100, fromAccountId: hdfc.id, toHoldingId: gold.id, note: "SGB tranche" },
  );
  const valuationRows: Array<typeof schema.invValuations.$inferInsert> = [];
  // Month-end values: invested so far plus a steady, slightly noisy return.
  for (const [holding, monthlyReturn, noise] of [[nifty, 0.011, 0.03], [flexi, 0.013, 0.035], [stocks, 0.009, 0.045], [fd, 0.0058, 0], [ppf, 0.0059, 0], [gold, 0.009, 0.02]] as const) {
    let value = 0;
    let lastMonth = "";
    const flows = transferRows.filter((t) => t.toHoldingId === holding.id).sort((a, b) => a.date.localeCompare(b.date));
    for (let cursor = flows[0]?.date.slice(0, 7) ?? ledgerStart.slice(0, 7); `${cursor}-28` <= today; cursor = addMonths(cursor, 1)) {
      value = Math.round(value * (1 + monthlyReturn + (rand() - 0.5) * noise));
      for (const f of flows) if (f.date.slice(0, 7) === cursor) value += f.amountPaise;
      lastMonth = cursor;
      if (holding === stocks && cursor > addMonths(today.slice(0, 7), -3)) continue; // a stale value to show the hint
      valuationRows.push({ holdingId: holding.id, date: `${cursor}-28`, valuePaise: value });
    }
    void lastMonth;
  }
  await insertChunks(transferRows, (chunk) => db.insert(schema.finTransfers).values(chunk), 100);
  await insertChunks(valuationRows, (chunk) => db.insert(schema.invValuations).values(chunk), 100);

  await insertChunks(txRows, (chunk) => db.insert(schema.transactions).values(chunk), 100);
  await insertChunks(budgetRows, (chunk) => db.insert(schema.budgets).values(chunk), 100);
  await insertChunks(savingsEntryRows, (chunk) => db.insert(schema.savingsEntries).values(chunk), 60);
  await insertChunks(prRows, (chunk) => db.insert(schema.personalRecords).values(chunk), 40);
  await db.insert(schema.goals).values([...yearGoals, ...nextYearGoals]);

  const counts: DemoSeedCounts = {
    year,
    tasks: taskRows.length + openTasks.length,
    wins: winRows.length,
    trackerLogs: trackerLogRows.length,
    bodyMetrics: bodyRows.length,
    dailyEntries: dailyEntryRows.length,
    learningSessions: learningSessionRows.length,
    workouts: workoutRows.length,
    workoutSets: workoutSetRows.length,
    quests: questRows.length,
    xpEvents: xpRows.length,
    transactions: txRows.length,
    transfers: transferRows.length,
    valuations: valuationRows.length,
    budgets: budgetRows.length,
    savingsEntries: savingsEntryRows.length,
    goals: yearGoals.length + nextYearGoals.length,
  };
  return counts;
}
