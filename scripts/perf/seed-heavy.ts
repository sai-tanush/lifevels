import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import type { QuestRequirement, TrackerLogMeta } from "../../src/server/db/schema";

const DEFAULT_DB = "./data/perf.db";

const TARGET = {
  days: 1096,
  transactions: 6000,
  workouts: 1100,
  trackerLogs: 3000,
  dailyEntries: 900,
  tasks: 2000,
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

function perfPath(): string {
  const raw = process.env.DATABASE_PATH?.trim() || DEFAULT_DB;
  const normalized = raw.replace(/\\/g, "/");
  if (!normalized.endsWith("data/perf.db")) {
    throw new Error(
      `Refusing to seed heavy data into DATABASE_PATH=${raw}. Use DATABASE_PATH=./data/perf.db.`,
    );
  }
  return path.resolve(process.cwd(), raw);
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function addDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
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

const AREAS = [
  { name: "Health", icon: "heart-pulse", color: "green", description: "Body, sleep and energy." },
  { name: "Career", icon: "briefcase", color: "blue", description: "Work, craft and income." },
  {
    name: "Finance",
    icon: "wallet",
    color: "orange",
    description: "Spending, saving and investing.",
  },
  {
    name: "Learning",
    icon: "book-open",
    color: "purple",
    description: "Courses, books and practice.",
  },
  {
    name: "Hobbies",
    icon: "palette",
    color: "yellow",
    description: "Badminton, reading and play.",
  },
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
  {
    name: "Incline Dumbbell Press",
    muscleGroup: "chest",
    stat: "STR",
    base: 18,
    step: 0.25,
    cap: 28,
  },
  { name: "Push-ups", muscleGroup: "chest", stat: "STR", base: 0, step: 0, cap: 0 },
  { name: "Deadlift", muscleGroup: "back", stat: "STR", base: 95, step: 1.0, cap: 140 },
  { name: "Bent-over Row", muscleGroup: "back", stat: "STR", base: 45, step: 0.5, cap: 65 },
  { name: "Pull-ups", muscleGroup: "back", stat: "STR", base: 0, step: 0, cap: 0 },
  { name: "Lat Pulldown", muscleGroup: "back", stat: "STR", base: 40, step: 0.4, cap: 57.5 },
  { name: "Barbell Squat", muscleGroup: "legs", stat: "STR", base: 75, step: 0.8, cap: 115 },
  { name: "Leg Press", muscleGroup: "legs", stat: "STR", base: 110, step: 1.2, cap: 160 },
  { name: "Romanian Deadlift", muscleGroup: "legs", stat: "STR", base: 55, step: 0.5, cap: 78 },
  {
    name: "Overhead Press",
    muscleGroup: "shoulders",
    stat: "STR",
    base: 32.5,
    step: 0.35,
    cap: 48,
  },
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
  Health: [
    "Morning walk 30 min",
    "Meal prep for the week",
    "Book dentist appointment",
    "Sleep by 11pm",
    "Stretch for 10 minutes",
    "Refill supplements",
  ],
  Career: [
    "Review sprint board",
    "Draft design doc",
    "Fix onboarding bug",
    "Prep 1:1 notes",
    "Ship billing fix",
    "Write release notes",
    "Refactor API client",
  ],
  Finance: [
    "Review monthly budget",
    "Pay credit card bill",
    "Check SIP statement",
    "Log weekend receipts",
    "Rebalance emergency fund",
    "Cancel unused subscription",
  ],
  Learning: [
    "Read 20 pages",
    "Finish system design chapter",
    "Practice SQL queries",
    "Watch ML lecture",
    "Write learning notes",
    "Build tiny project",
  ],
  Hobbies: [
    "Book badminton court",
    "Restring racket",
    "Plan weekend ride",
    "Photo walk",
    "Try new recipe",
  ],
  Relationships: [
    "Call parents",
    "Plan dinner with friends",
    "Reply to Rohan",
    "Birthday gift for Meera",
    "Weekend coffee catch-up",
  ],
};

const WIN_TEXTS: Record<string, string[]> = {
  Health: [
    "Slept 8 hours without snoozing",
    "Hit a new plank record",
    "Walked 10k steps before lunch",
  ],
  Career: ["Shipped the billing fix", "Got great feedback in review", "Mentored a new teammate"],
  Finance: [
    "Stayed under the grocery budget",
    "Automated this month's SIP",
    "Skipped an impulse purchase",
  ],
  Learning: [
    "Finished the system design primer",
    "Explained caching to a friend",
    "Built a tiny RAG demo",
  ],
  Hobbies: [
    "Won three badminton games in a row",
    "Broke 100 pages in a week",
    "Tried a new court across town",
  ],
  Relationships: [
    "Long call with family",
    "Surprised a friend with coffee",
    "Planned the December trip",
  ],
};

const LEARNING_FIELDS = [
  { name: "AI/ML", icon: "brain", color: "purple" },
  { name: "System Design", icon: "code", color: "blue" },
  { name: "Books", icon: "book-open", color: "orange" },
  { name: "Finance & Econ", icon: "trending-up", color: "green" },
] as const;

const LEARNING_ITEMS = [
  { field: "AI/ML", type: "course", title: "Deep Learning Specialization", status: "completed" },
  {
    field: "AI/ML",
    type: "book",
    title: "Designing Machine Learning Systems",
    status: "completed",
  },
  { field: "AI/ML", type: "project", title: "RAG over personal notes", status: "completed" },
  { field: "AI/ML", type: "course", title: "Transformers from scratch", status: "in_progress" },
  {
    field: "System Design",
    type: "book",
    title: "Designing Data-Intensive Applications",
    status: "completed",
  },
  { field: "System Design", type: "topic", title: "Caching and CDNs", status: "completed" },
  { field: "System Design", type: "project", title: "Rate limiter in Go", status: "completed" },
  { field: "System Design", type: "topic", title: "Distributed consensus", status: "in_progress" },
  { field: "Books", type: "book", title: "The Psychology of Money", status: "completed" },
  { field: "Books", type: "book", title: "Atomic Habits", status: "completed" },
  { field: "Books", type: "book", title: "The Pragmatic Programmer", status: "completed" },
  { field: "Books", type: "book", title: "Thinking, Fast and Slow", status: "completed" },
  { field: "Books", type: "book", title: "The Almanack of Naval Ravikant", status: "in_progress" },
  {
    field: "Finance & Econ",
    type: "course",
    title: "Personal Finance Foundations",
    status: "completed",
  },
  {
    field: "Finance & Econ",
    type: "topic",
    title: "Index funds and taxation",
    status: "completed",
  },
  {
    field: "Finance & Econ",
    type: "topic",
    title: "Reading balance sheets",
    status: "in_progress",
  },
] as const;

async function main(): Promise<void> {
  const dbFile = perfPath();
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${dbFile}${suffix}`, { force: true });
  }
  fs.mkdirSync(path.dirname(dbFile), { recursive: true });
  process.env.DATABASE_PATH = dbFile;

  const { sqlite } = await import("../../src/server/db/client");
  const { runMigrations } = await import("../../src/server/db/migrate");
  runMigrations();

  const rand = mulberry32(20280101);
  const today = isoDate(new Date());
  const year = Number(today.slice(0, 4));
  const allDates: string[] = [];
  for (let i = TARGET.days - 1; i >= 0; i -= 1) {
    allDates.push(addDays(today, -i));
  }
  const dates = allDates;
  const now = Date.now();

  const areas = AREAS.map((area, index) => ({
    id: crypto.randomUUID(),
    ...area,
    sortOrder: index + 1,
    createdAt: now - 90_000_000_000,
    updatedAt: now - 90_000_000_000,
  }));
  const areaByName: Map<string, (typeof areas)[number]> = new Map(areas.map((a) => [a.name, a]));
  const categories = CATEGORIES.map((category, index) => ({
    id: crypto.randomUUID(),
    ...category,
    sortOrder: index + 1,
    active: 1,
    createdAt: now - 90_000_000_000,
    updatedAt: now - 90_000_000_000,
  }));
  const categoryByName: Map<string, (typeof categories)[number]> = new Map(
    categories.map((c) => [`${c.type}:${c.name}`, c]),
  );
  const exercises = EXERCISES.map((exercise, index) => ({
    id: crypto.randomUUID(),
    name: exercise.name,
    muscleGroup: exercise.muscleGroup,
    stat: exercise.stat,
    createdAt: now - 90_000_000_000 + index,
  }));
  const exerciseByName: Map<string, { id: string }> = new Map(exercises.map((e) => [e.name, e]));

  const trackerInputs = [
    {
      name: "Badminton",
      icon: "activity",
      areaId: areaByName.get("Hobbies")?.id ?? null,
      kind: "duration",
      unit: "min",
      targetValue: 180,
      targetPeriod: "week",
      sortOrder: 1,
    },
    {
      name: "Reading",
      icon: "book-open",
      areaId: areaByName.get("Learning")?.id ?? null,
      kind: "count",
      unit: "pages",
      targetValue: 20,
      targetPeriod: "day",
      sortOrder: 2,
    },
    {
      name: "Meditation",
      icon: "brain",
      areaId: areaByName.get("Health")?.id ?? null,
      kind: "bool",
      unit: "",
      targetValue: 1,
      targetPeriod: "day",
      sortOrder: 3,
    },
    {
      name: "Journaling",
      icon: "pen-line",
      areaId: areaByName.get("Health")?.id ?? null,
      kind: "bool",
      unit: "",
      targetValue: 1,
      targetPeriod: "day",
      sortOrder: 4,
    },
  ];
  const trackers = trackerInputs.map((t) => ({
    id: crypto.randomUUID(),
    ...t,
    active: 1,
    createdAt: now - 90_000_000_000,
    updatedAt: now - 90_000_000_000,
  }));

  const learningFields = LEARNING_FIELDS.map((field, index) => ({
    id: crypto.randomUUID(),
    ...field,
    sortOrder: index + 1,
    createdAt: now - 90_000_000_000,
    updatedAt: now - 90_000_000_000,
  }));
  const fieldByName: Map<string, (typeof learningFields)[number]> = new Map(
    learningFields.map((f) => [f.name, f]),
  );
  const learningItems = LEARNING_ITEMS.map((item) => ({
    id: crypto.randomUUID(),
    fieldId: fieldByName.get(item.field)!.id,
    type: item.type,
    title: item.title,
    status: item.status,
    progressPct: item.status === "completed" ? 100 : randInt(rand, 30, 70),
    url: null,
    notes: null,
    startedAt: addDays(today, -randInt(rand, 60, 900)),
    finishedAt: item.status === "completed" ? addDays(today, -randInt(rand, 5, 850)) : null,
    createdAt: now - 80_000_000_000,
    updatedAt: now - 80_000_000_000,
  }));
  const learningItemsByField = new Map<string, typeof learningItems>();
  for (const item of learningItems) {
    const list = learningItemsByField.get(item.fieldId) ?? [];
    list.push(item);
    learningItemsByField.set(item.fieldId, list);
  }

  const savingsGoals = [
    {
      id: crypto.randomUUID(),
      name: "Emergency Fund",
      targetPaise: 400000 * 100,
      deadline: `${year + 1}-03-31`,
      note: "Six months of expenses",
    },
    {
      id: crypto.randomUUID(),
      name: "Travel Fund",
      targetPaise: 120000 * 100,
      deadline: `${year + 1}-06-30`,
      note: "Japan trip",
    },
    {
      id: crypto.randomUUID(),
      name: "New Laptop",
      targetPaise: 200000 * 100,
      deadline: `${year + 1}-01-31`,
      note: "Replace ageing work machine",
    },
  ];

  type Row = Record<string, unknown>;
  const dailyEntries: Row[] = [];
  const tasks: Row[] = [];
  const wins: Row[] = [];
  const trackerLogs: Row[] = [];
  const bodyMetrics: Row[] = [];
  const learningSessions: Row[] = [];
  const learningNotes: Row[] = [];
  const workouts: Row[] = [];
  const workoutSets: Row[] = [];
  const quests: Row[] = [];
  const xpEvents: Row[] = [];
  const transactions: Row[] = [];
  const budgets: Row[] = [];
  const savingsEntries: Row[] = [];
  const calendarEvents: Row[] = [];

  const addXp = (
    date: string,
    module: string,
    sourceId: string,
    reason: string,
    xp: number,
    stat?: string,
  ) => {
    xpEvents.push({
      id: crypto.randomUUID(),
      ts: middayTs(date) + xpEvents.length,
      module,
      sourceId,
      xp,
      stat: stat ?? null,
      reason,
    });
  };

  let dailyTarget = 0;
  let taskTarget = 0;
  let logTarget = 0;
  let sessionTarget = 0;

  for (let i = 0; i < dates.length; i += 1) {
    const date = dates[i];
    const [y, m, d] = date.split("-").map(Number);
    const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    const progress = i / Math.max(1, dates.length - 1);

    dailyTarget = Math.floor(((i + 1) * TARGET.dailyEntries) / dates.length);
    const dailyOn = dailyEntries.length < dailyTarget;

    logTarget = Math.floor(((i + 1) * TARGET.trackerLogs) / dates.length);
    taskTarget = Math.floor(((i + 1) * TARGET.tasks) / dates.length);
    sessionTarget = Math.floor(((i + 1) * 520) / dates.length);

    if (dailyOn) {
      dailyEntries.push({
        date,
        top3: JSON.stringify([
          pick(rand, TASK_TITLES.Health),
          pick(rand, TASK_TITLES.Career),
          pick(rand, TASK_TITLES.Learning),
        ]),
        mood: randInt(rand, 1, 5),
        energy: randInt(rand, 1, 5),
        journal:
          rand() < 0.35
            ? pick(rand, [
                "Felt sharp today.",
                "Good focus in the afternoon.",
                "Slow start, strong finish.",
                "Tired but satisfied.",
              ])
            : null,
        createdAt: middayTs(date),
        updatedAt: middayTs(date),
      });
      if (rand() < 0.55) {
        quests.push({
          id: crypto.randomUUID(),
          date,
          kind: "daily",
          title: "Daily Quest",
          requirements: JSON.stringify(QUEST_REQUIREMENTS),
          manualProgress: JSON.stringify([0, 0, 0, 0]),
          status: rand() < 0.62 ? "cleared" : "failed",
          rewardXp: 150,
          penaltyXp: 50,
          clearedAt: null,
          createdAt: middayTs(date),
          updatedAt: middayTs(date),
        });
        if (quests[quests.length - 1].status === "cleared") {
          addXp(date, "gym", `quest:${date}`, "quest.cleared", 150, "END");
        }
      }
    }

    if (i % 2 === 0) {
      bodyMetrics.push({
        id: crypto.randomUUID(),
        date,
        weight: roundTo(84 - 10 * progress + Math.sin(i / 17) * 0.4 + (rand() - 0.5) * 0.25, 0.1),
        bodyFat: i % 30 === 0 ? roundTo(25 - 6 * progress, 0.1) : null,
        waist: i % 30 === 5 ? roundTo(96 - 11 * progress, 0.5) : null,
        chest: i % 30 === 5 ? roundTo(97 + 4.5 * progress, 0.5) : null,
        arm: i % 30 === 5 ? roundTo(33 + 2.7 * progress, 0.1) : null,
        sleepHours: rand() < 0.85 ? roundTo(6.4 + rand() * 1.7, 0.1) : null,
        steps: randInt(rand, 3500, 13500),
        note: null,
        createdAt: middayTs(date),
        updatedAt: middayTs(date),
      });
    }

    while (trackerLogs.length < logTarget) {
      const idx = trackerLogs.length;
      const tracker = trackers[idx % trackers.length];
      const kindIndex = idx % 4;
      let value: number;
      let meta: TrackerLogMeta | null = null;
      if (tracker.name === "Badminton") {
        const matchesPlayed = randInt(rand, 2, 4);
        const matchesWon = randInt(rand, 0, matchesPlayed);
        meta = { matchesPlayed, matchesWon, intensity: randInt(rand, 3, 5) };
        value = randInt(rand, 60, 120);
      } else if (tracker.name === "Reading") {
        value = randInt(rand, 10, 40);
      } else {
        value = 1;
      }
      if (kindIndex === 1 && rand() < 0.5) continue;
      trackerLogs.push({
        id: crypto.randomUUID(),
        trackerId: tracker.id,
        date,
        value,
        note: null,
        meta: meta ? JSON.stringify(meta) : null,
        createdAt: middayTs(date),
      });
      if (trackerLogs.length % 3 === 0) {
        addXp(date, "hobbies", `tracker:${date}:${idx}`, "tracker.log", 10);
      }
    }

    if (sessionTarget > learningSessions.length) {
      const field = pick(rand, learningFields);
      const items = learningItemsByField.get(field.id) ?? [];
      const item = items.length > 0 && rand() < 0.7 ? pick(rand, items) : null;
      learningSessions.push({
        id: crypto.randomUUID(),
        itemId: item?.id ?? null,
        fieldId: field.id,
        date,
        minutes: randInt(rand, 30, 110),
        notes: rand() < 0.3 ? "Took notes on the core idea." : null,
        createdAt: middayTs(date),
      });
    }
    if (sessionTarget - learningSessions.length > 1) {
      const field = pick(rand, learningFields);
      learningSessions.push({
        id: crypto.randomUUID(),
        itemId: null,
        fieldId: field.id,
        date,
        minutes: randInt(rand, 20, 80),
        notes: null,
        createdAt: middayTs(date),
      });
    }

    if (dow === 6 && rand() < 0.3) {
      learningNotes.push({
        id: crypto.randomUUID(),
        date,
        fieldId: pick(rand, learningFields).id,
        text: pick(rand, [
          "Caching is mostly about choosing what to forget.",
          "Compounding needs boring inputs and long time.",
          "Small batches make feedback cheaper than big plans.",
        ]),
        createdAt: middayTs(date),
      });
    }

    while (tasks.length < taskTarget) {
      const idx = tasks.length;
      const areaName = pick(rand, AREAS).name;
      const recent = date >= addDays(today, -20);
      const open = recent && rand() < 0.45;
      const status = open ? (rand() < 0.3 ? "in_progress" : "todo") : "done";
      tasks.push({
        id: crypto.randomUUID(),
        title: pick(rand, TASK_TITLES[areaName]),
        description: null,
        goalId: null,
        areaId: areaByName.get(areaName)?.id ?? null,
        priority: pick(rand, ["low", "medium", "medium", "high", "urgent"]),
        dueDate: date,
        status,
        doneAt: status === "done" ? middayTs(date) + idx * 1000 : null,
        recurrenceRule: idx % 50 === 0 ? "FREQ=WEEKLY;BYDAY=MO" : null,
        sortOrder: idx + 1,
        createdAt: middayTs(date),
        updatedAt: middayTs(date),
      });
    }

    if (rand() < 0.3) {
      const areaName = pick(rand, AREAS).name;
      wins.push({
        id: crypto.randomUUID(),
        date,
        text: pick(rand, WIN_TEXTS[areaName]),
        areaId: areaByName.get(areaName)?.id ?? null,
        createdAt: middayTs(date),
      });
    }

    for (let extraWorkout = 0; extraWorkout < (i < 4 ? 2 : 1); extraWorkout += 1) {
      const type = dow === 5 ? "cardio" : dow === 6 && rand() < 0.4 ? "mixed" : "strength";
      const durationMin = randInt(rand, 35, 75);
      const workoutId = crypto.randomUUID();
      const workoutXp = 60 + durationMin;
      workouts.push({
        id: workoutId,
        date,
        type,
        durationMin,
        notes: null,
        xpAwarded: workoutXp,
        createdAt: middayTs(date),
        updatedAt: middayTs(date),
      });
      addXp(date, "gym", workoutId, "workout.finish", workoutXp, "STR");

      const pools: Record<string, string[]> = {
        push: [
          "Bench Press",
          "Incline Dumbbell Press",
          "Overhead Press",
          "Lateral Raise",
          "Tricep Pushdown",
        ],
        pull: ["Deadlift", "Bent-over Row", "Pull-ups", "Lat Pulldown", "Bicep Curls"],
        legs: ["Barbell Squat", "Leg Press", "Romanian Deadlift", "Sit-ups", "Plank"],
      };
      const split = dow === 1 ? "push" : dow === 3 ? "pull" : "legs";
      const names =
        type === "cardio" ? ["Running", "Cycling", "Stretching", "Burpees"] : pools[split];
      let setNo = 0;
      for (const name of names) {
        const exercise = exerciseByName.get(name)!;
        const config = EXERCISES.find((item) => item.name === name);
        const sets = type === "cardio" ? 1 : 3;
        for (let s = 1; s <= sets; s += 1) {
          setNo += 1;
          if (name === "Running") {
            workoutSets.push({
              id: crypto.randomUUID(),
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: null,
              weightKg: null,
              durationSec: randInt(rand, 900, 2400),
              distanceKm: roundTo(2.5 + progress * 3.5 + rand() * 1.5, 0.1),
              createdAt: middayTs(date),
            });
          } else if (name === "Plank") {
            workoutSets.push({
              id: crypto.randomUUID(),
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: null,
              weightKg: null,
              durationSec: randInt(rand, 45, 90),
              distanceKm: null,
              createdAt: middayTs(date),
            });
          } else if (!config || config.base === 0) {
            workoutSets.push({
              id: crypto.randomUUID(),
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: randInt(rand, 8, 20),
              weightKg: null,
              durationSec: null,
              distanceKm: null,
              createdAt: middayTs(date),
            });
          } else {
            const weightKg = roundTo(
              Math.min(
                config.cap,
                config.base + (config.cap - config.base) * progress + (rand() - 0.5) * 2,
              ),
              2.5,
            );
            workoutSets.push({
              id: crypto.randomUUID(),
              workoutId,
              exerciseId: exercise.id,
              setNo,
              reps: randInt(rand, 6, 12),
              weightKg,
              durationSec: null,
              distanceKm: null,
              createdAt: middayTs(date),
            });
          }
        }
      }
    }

    const baseTx = 5;
    const extraTx = i % 2 === 0 && i < 1040 ? 1 : 0;
    for (let t = 0; t < baseTx + extraTx && transactions.length < TARGET.transactions; t += 1) {
      const roll = rand();
      const isIncome = d === 1 && t === 0;
      const category = isIncome
        ? categoryByName.get("income:Salary")!
        : roll < 0.4
          ? categoryByName.get("expense:Food")!
          : roll < 0.6
            ? categoryByName.get("expense:Groceries")!
            : roll < 0.75
              ? categoryByName.get("expense:Transport")!
              : roll < 0.85
                ? categoryByName.get("expense:Shopping")!
                : roll < 0.92
                  ? categoryByName.get("expense:Bills & Utilities")!
                  : categoryByName.get("expense:Entertainment")!;
      transactions.push({
        id: crypto.randomUUID(),
        date,
        amountPaise: isIncome ? 160000 * 100 : randInt(rand, 50, 3200) * 100,
        type: isIncome ? "income" : "expense",
        categoryId: category.id,
        account: pick(rand, ["UPI", "Card", "Cash", "Bank"]),
        note: pick(rand, [
          "Breakfast",
          "Lunch",
          "Coffee",
          "Groceries",
          "Metro",
          "Shopping",
          "Bills",
          "Movie",
        ]),
        recurringId: null,
        createdAt: middayTs(date),
        updatedAt: middayTs(date),
      });
    }

    if (d === 1 && date >= addDays(today, -1100)) {
      for (const goal of savingsGoals)
        savingsEntries.push({
          id: crypto.randomUUID(),
          goalId: goal.id,
          date,
          amountPaise:
            (goal.name === "Emergency Fund" ? 20000 : goal.name === "Travel Fund" ? 5000 : 12000) *
            100,
          note: "Monthly transfer",
          createdAt: middayTs(date),
        });
    }

    if (d === 15 && rand() < 0.8) {
      calendarEvents.push({
        id: crypto.randomUUID(),
        externalId: `evt-${i}-${randInt(rand, 1, 9999)}`,
        start: new Date(`${date}T10:00:00+05:30`),
        end: new Date(`${date}T11:00:00+05:30`),
        title: pick(rand, ["Team sync", "Badminton", "Gym", "Dinner with friends", "Study block"]),
        source: "google",
        allDay: 0,
        updatedAt: new Date(now - 10_000_000),
      });
    }
  }

  const months: string[] = [];
  {
    let cursor = `${year - 2}-01`;
    const endMonth = today.slice(0, 7);
    while (cursor <= endMonth) {
      months.push(cursor);
      const [my, mm] = cursor.split("-").map(Number);
      cursor = mm === 12 ? `${my + 1}-01` : `${my}-${pad2(mm + 1)}`;
    }
  }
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
      budgets.push({
        id: crypto.randomUUID(),
        categoryId: category.id,
        month,
        limitPaise: limit * 100,
        createdAt: now - 60_000_000_000,
        updatedAt: now - 60_000_000_000,
      });
    }
  }

  const goals: Row[] = [];
  const goalByYear: Array<{ id: string; year: number }> = [];
  const goalSeed = [
    {
      title: "Train consistently",
      area: "Health",
      target: 200,
      unit: "sessions",
      metric: "gym.sessions.count",
    },
    {
      title: "Reach target weight",
      area: "Health",
      target: 72,
      unit: "kg",
      metric: "body.weight.latest",
    },
    { title: "Ship major projects", area: "Career", target: 4, unit: "projects", metric: null },
    {
      title: "Save a big cushion",
      area: "Finance",
      target: 500000,
      unit: "₹",
      metric: "finance.savings.total",
    },
    {
      title: "Study deeply",
      area: "Learning",
      target: 300,
      unit: "hours",
      metric: "learning.hours.sum",
    },
    {
      title: "Stay close to people",
      area: "Relationships",
      target: 24,
      unit: "meetups",
      metric: null,
    },
  ];
  for (let y = year - 2; y <= year + 1; y += 1) {
    for (let gi = 0; gi < goalSeed.length; gi += 1) {
      const seed = goalSeed[gi];
      const id = crypto.randomUUID();
      goals.push({
        id,
        title: `${seed.title} ${y}`,
        description: null,
        areaId: areaByName.get(seed.area)?.id ?? null,
        level: "year",
        parentId: null,
        periodStart: `${y}-01-01`,
        periodEnd: `${y}-12-31`,
        status: y < year ? "completed" : "active",
        targetValue: seed.target,
        unit: seed.unit,
        metricSource: seed.metric,
        manualProgress: seed.metric ? 0 : randInt(rand, 20, 90),
        sortOrder: gi + 1,
        createdAt: now - 70_000_000_000 + gi,
        updatedAt: now - 1_000_000 + gi,
      });
      if (y === year) goalByYear.push({ id, year: y });
    }
    for (let q = 1; q <= 4; q += 1) {
      const startMonth = (q - 1) * 3 + 1;
      const endMonth = q * 3;
      const parent = goalByYear.find((g) => g.year === y);
      const id = crypto.randomUUID();
      goals.push({
        id,
        title: `Q${q} ${y} focus`,
        description: null,
        areaId: areaByName.get("Career")?.id ?? null,
        level: "quarter",
        parentId: parent?.id ?? null,
        periodStart: `${y}-${pad2(startMonth)}-01`,
        periodEnd: `${y}-${pad2(endMonth)}-${pad2(new Date(Date.UTC(y, endMonth, 0)).getUTCDate())}`,
        status: y < year ? "completed" : q < 4 && y === year ? "completed" : "active",
        targetValue: 1,
        unit: "milestone",
        metricSource: null,
        manualProgress: randInt(rand, 10, 95),
        sortOrder: q,
        createdAt: now - 65_000_000_000 + q,
        updatedAt: now - 1_000_000 + q,
      });
    }
  }

  const prs = [
    ["Bench Press", "weight", 82.5],
    ["Bench Press", "reps", 8],
    ["Deadlift", "weight", 140],
    ["Barbell Squat", "weight", 115],
    ["Pull-ups", "reps", 18],
    ["Overhead Press", "weight", 47.5],
    ["Running", "distance", 10],
    ["Plank", "duration", 180],
    ["Bent-over Row", "weight", 65],
  ].map(([name, metric, value], index) => ({
    id: crypto.randomUUID(),
    exerciseId: exerciseByName.get(name as string)!.id,
    metric: metric as string,
    value: value as number,
    date: addDays(today, -20 - index * 12),
    createdAt: now - 20_000_000,
    updatedAt: now - 20_000_000,
  }));

  const reviewsRows: Row[] = [];
  for (let y = year - 2; y <= year; y += 1) {
    for (let q = 1; q <= 4; q += 1) {
      const startMonth = (q - 1) * 3 + 1;
      const endMonth = q * 3;
      const periodStart = `${y}-${pad2(startMonth)}-01`;
      const periodEnd = `${y}-${pad2(endMonth)}-${pad2(new Date(Date.UTC(y, endMonth, 0)).getUTCDate())}`;
      if (periodStart > today) continue;
      reviewsRows.push({
        id: crypto.randomUUID(),
        type: "quarter",
        periodStart,
        periodEnd,
        answers: JSON.stringify({ win: "Kept the streak alive", next: "Protect morning blocks" }),
        createdAt: now - 30_000_000,
        updatedAt: now - 30_000_000,
      });
    }
    if (y < year) {
      reviewsRows.push({
        id: crypto.randomUUID(),
        type: "year",
        periodStart: `${y}-01-01`,
        periodEnd: `${y}-12-31`,
        answers: JSON.stringify({ theme: "Compound quietly", lesson: "Consistency compounds" }),
        createdAt: now - 30_000_000,
        updatedAt: now - 30_000_000,
      });
    }
  }

  const visionRows: Row[] = [];
  for (let y = year - 2; y <= year + 1; y += 1) {
    visionRows.push({
      id: crypto.randomUUID(),
      year: y,
      areaId: null,
      theme: "Build quietly, compound daily.",
      statement: "Small consistent reps across health, craft and money.",
      updatedAt: new Date(now - 10_000_000),
    });
    for (const area of areas) {
      visionRows.push({
        id: crypto.randomUUID(),
        year: y,
        areaId: area.id,
        theme: null,
        statement: `A calmer, stronger ${area.name.toLowerCase()} year.`,
        updatedAt: new Date(now - 10_000_000),
      });
    }
  }

  const settingsRows = [
    ["timezone", "Asia/Kolkata"],
    ["week_start", "1"],
    ["currency", "INR"],
    ["body.target.weight", "72"],
    ["body.target.body_fat", "17"],
    ["body.target.waist", "84"],
    ["body.target.sleep_hours", "7.5"],
    ["body.target.steps", "8000"],
    ["hunter.name", "Kael"],
    ["hunter.title", "Iron Apprentice"],
  ].map(([key, value]) => ({ key, value, updatedAt: now - 90_000_000_000 }));

  const recurring = [
    {
      name: "Rent",
      type: "expense",
      amount: 28000 * 100,
      category: "expense:Rent",
      freq: "monthly",
      day: 3,
    },
    {
      name: "SIP",
      type: "expense",
      amount: 25000 * 100,
      category: "expense:Investments/SIP",
      freq: "monthly",
      day: 5,
    },
    {
      name: "Music",
      type: "expense",
      amount: 999 * 100,
      category: "expense:Subscriptions",
      freq: "monthly",
      day: 7,
    },
    {
      name: "Salary",
      type: "income",
      amount: 160000 * 100,
      category: "income:Salary",
      freq: "monthly",
      day: 1,
    },
    {
      name: "Electricity",
      type: "expense",
      amount: 3000 * 100,
      category: "expense:Bills & Utilities",
      freq: "monthly",
      day: 10,
    },
  ].map((r) => ({
    id: crypto.randomUUID(),
    name: r.name,
    type: r.type,
    amountPaise: r.amount,
    categoryId: categoryByName.get(r.category)?.id ?? null,
    frequency: r.freq,
    dayOfMonth: r.day,
    startDate: `${year - 2}-01-01`,
    endDate: null,
    account: "Bank",
    note: null,
    active: 1,
    lastRunDate: addDays(today, -5),
    createdAt: now - 80_000_000_000,
    updatedAt: now - 80_000_000_000,
  }));

  const achievementsRows = [
    "first_workout",
    "streak_7",
    "streak_30",
    "first_goal",
    "first_savings",
  ].map((key, i) => ({
    id: crypto.randomUUID(),
    key,
    unlockedAt: now - (i + 1) * 86_400_000,
    createdAt: now - 80_000_000_000,
  }));

  sqlite.pragma("foreign_keys = OFF");
  sqlite.transaction(() => {
    const insertMany = (table: string, rows: Row[]) => {
      if (rows.length === 0) return;
      const keys = Object.keys(rows[0]);
      const columns = keys.map((key) => key.replace(/[A-Z]/g, (char) => `_${char.toLowerCase()}`));
      const placeholders = columns.map(() => "?").join(",");
      const stmt = sqlite.prepare(
        `INSERT INTO "${table}" (${columns.map((c) => `"${c}"`).join(",")}) VALUES (${placeholders})`,
      );
      for (const row of rows) {
        const values = keys.map((column) => {
          const value = row[column];
          if (value instanceof Date) return value.getTime();
          if (value && typeof value === "object" && !Array.isArray(value))
            return JSON.stringify(value);
          if (typeof value === "boolean") return value ? 1 : 0;
          return value ?? null;
        });
        stmt.run(...values);
      }
    };

    insertMany("areas", areas);
    insertMany("fin_categories", categories);
    insertMany("exercises", exercises);
    insertMany("trackers", trackers);
    insertMany("learning_fields", learningFields);
    insertMany("learning_items", learningItems);
    insertMany("savings_goals", savingsGoals);
    insertMany("quest_templates", [
      {
        id: crypto.randomUUID(),
        kind: "daily",
        title: "Daily Quest",
        requirements: JSON.stringify(QUEST_REQUIREMENTS),
        rewardXp: 150,
        active: 1,
        sortOrder: 1,
        createdAt: now - 90_000_000_000,
        updatedAt: now - 90_000_000_000,
      },
    ]);
    insertMany("settings", settingsRows);
    insertMany("vision", visionRows);
    insertMany("goals", goals);
    insertMany("tasks", tasks);
    insertMany("daily_entries", dailyEntries);
    insertMany("wins", wins);
    insertMany("reviews", reviewsRows);
    insertMany("tracker_logs", trackerLogs);
    insertMany("body_metrics", bodyMetrics);
    insertMany("learning_sessions", learningSessions);
    insertMany("learning_notes", learningNotes);
    insertMany("recurring_transactions", recurring);
    insertMany("transactions", transactions);
    insertMany("budgets", budgets);
    insertMany("savings_entries", savingsEntries);
    insertMany("workouts", workouts);
    insertMany("workout_sets", workoutSets);
    insertMany("personal_records", prs);
    insertMany("quests", quests);
    insertMany("xp_events", xpEvents);
    insertMany("achievements", achievementsRows);
    insertMany("calendar_events_cache", calendarEvents);
    insertMany("reminder_settings", [
      {
        key: "default",
        enabled: 1,
        time: "20:00",
        lastSentDate: null,
        updatedAt: now - 90_000_000_000,
      },
    ]);
    insertMany(
      "job_runs",
      Array.from({ length: 10 }, (_, index) => ({
        id: crypto.randomUUID(),
        jobName: index % 2 === 0 ? "backup" : "export",
        startedAt: now - index * 86_400_000,
        finishedAt: now - index * 86_400_000 + 420,
        status: "success",
        message: "ok",
        durationMs: 420,
      })),
    );
  })();
  sqlite.pragma("foreign_keys = ON");

  const count = (table: string) =>
    (sqlite.prepare(`SELECT COUNT(*) AS c FROM "${table}"`).get() as { c: number }).c;

  console.log(
    "Heavy seed complete:",
    JSON.stringify(
      {
        database: dbFile,
        days: dates.length,
        transactions: count("transactions"),
        workouts: count("workouts"),
        workoutSets: count("workout_sets"),
        trackerLogs: count("tracker_logs"),
        dailyEntries: count("daily_entries"),
        tasks: count("tasks"),
        goals: count("goals"),
        xpEvents: count("xp_events"),
        totalRows: (
          sqlite
            .prepare(
              "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
            )
            .all() as Array<{ name: string }>
        ).reduce((sum, row) => sum + count(row.name), 0),
      },
      null,
      2,
    ),
  );
  sqlite.close();
}

main().catch((error) => {
  console.error("Heavy seed failed:", error);
  process.exitCode = 1;
});
