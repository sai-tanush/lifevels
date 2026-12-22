import { eq } from "drizzle-orm";
import { db as legacyDb, type AppDatabase } from "./client";
import {
  areas,
  exercises,
  finCategories,
  questTemplates,
  settings,
  trackers,
  type GymStat,
  type MuscleGroup,
  type QuestRequirement,
} from "./schema";

const SEED_AREAS = [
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

const SEED_CATEGORIES: Array<{
  name: string;
  type: "income" | "expense";
  icon: string;
  color: "gray" | "brown" | "orange" | "yellow" | "green" | "blue" | "purple" | "pink" | "red";
}> = [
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
];

const SEED_EXERCISES: Array<{ name: string; muscleGroup: MuscleGroup; stat: GymStat }> = [
  { name: "Push-ups", muscleGroup: "chest", stat: "STR" },
  { name: "Bench Press", muscleGroup: "chest", stat: "STR" },
  { name: "Incline Dumbbell Press", muscleGroup: "chest", stat: "STR" },
  { name: "Chest Fly", muscleGroup: "chest", stat: "STR" },
  { name: "Pull-ups", muscleGroup: "back", stat: "STR" },
  { name: "Bent-over Row", muscleGroup: "back", stat: "STR" },
  { name: "Lat Pulldown", muscleGroup: "back", stat: "STR" },
  { name: "Deadlift", muscleGroup: "back", stat: "STR" },
  { name: "Seated Cable Row", muscleGroup: "back", stat: "STR" },
  { name: "Overhead Press", muscleGroup: "shoulders", stat: "STR" },
  { name: "Lateral Raise", muscleGroup: "shoulders", stat: "STR" },
  { name: "Face Pull", muscleGroup: "shoulders", stat: "VIT" },
  { name: "Barbell Squat", muscleGroup: "legs", stat: "STR" },
  { name: "Goblet Squat", muscleGroup: "legs", stat: "STR" },
  { name: "Squats", muscleGroup: "legs", stat: "STR" },
  { name: "Lunges", muscleGroup: "legs", stat: "STR" },
  { name: "Leg Press", muscleGroup: "legs", stat: "STR" },
  { name: "Romanian Deadlift", muscleGroup: "legs", stat: "STR" },
  { name: "Calf Raises", muscleGroup: "legs", stat: "END" },
  { name: "Bicep Curls", muscleGroup: "arms", stat: "STR" },
  { name: "Tricep Pushdown", muscleGroup: "arms", stat: "STR" },
  { name: "Dips", muscleGroup: "arms", stat: "STR" },
  { name: "Plank", muscleGroup: "core", stat: "END" },
  { name: "Sit-ups", muscleGroup: "core", stat: "END" },
  { name: "Crunches", muscleGroup: "core", stat: "END" },
  { name: "Leg Raises", muscleGroup: "core", stat: "END" },
  { name: "Russian Twists", muscleGroup: "core", stat: "AGI" },
  { name: "Mountain Climbers", muscleGroup: "core", stat: "AGI" },
  { name: "Burpees", muscleGroup: "full_body", stat: "END" },
  { name: "Running", muscleGroup: "cardio", stat: "END" },
  { name: "Cycling", muscleGroup: "cardio", stat: "END" },
  { name: "Jump Rope", muscleGroup: "cardio", stat: "AGI" },
  { name: "Rowing", muscleGroup: "cardio", stat: "END" },
  { name: "Swimming", muscleGroup: "cardio", stat: "END" },
  { name: "Badminton Footwork", muscleGroup: "cardio", stat: "AGI" },
  { name: "Shadow Boxing", muscleGroup: "cardio", stat: "AGI" },
  { name: "Stretching", muscleGroup: "mobility", stat: "VIT" },
  { name: "Yoga", muscleGroup: "mobility", stat: "VIT" },
];

const DAILY_QUEST_REQUIREMENTS: QuestRequirement[] = [
  { exercise: "Push-ups", target: 20, unit: "reps" },
  { exercise: "Sit-ups", target: 20, unit: "reps" },
  { exercise: "Squats", target: 20, unit: "reps" },
  { exercise: "Running", target: 1, unit: "km" },
];

const DEFAULT_SETTINGS: Array<{ key: string; value: string }> = [
  { key: "timezone", value: "Asia/Kolkata" },
  { key: "week_start", value: "1" },
  { key: "currency", value: "INR" },
];

export function seedDefaults(targetDb: AppDatabase = legacyDb): void {
  // Areas
  for (const [index, area] of SEED_AREAS.entries()) {
    targetDb
      .insert(areas)
      .values({ ...area, sortOrder: index + 1 })
      .onConflictDoNothing()
      .run();
  }

  const areaRows = targetDb.select().from(areas).all();
  const areaByName = new Map(areaRows.map((area) => [area.name, area]));

  // Finance categories
  for (const [index, category] of SEED_CATEGORIES.entries()) {
    targetDb
      .insert(finCategories)
      .values({ ...category, sortOrder: index + 1 })
      .onConflictDoNothing()
      .run();
  }

  // Exercises
  targetDb.insert(exercises).values(SEED_EXERCISES).onConflictDoNothing().run();

  // Trackers
  const seedTrackers = [
    {
      name: "Badminton",
      icon: "activity",
      areaId: areaByName.get("Hobbies")?.id ?? null,
      kind: "duration" as const,
      unit: "min",
      targetValue: 60,
      targetPeriod: "week" as const,
      sortOrder: 1,
    },
    {
      name: "Reading",
      icon: "book-open",
      areaId: areaByName.get("Learning")?.id ?? null,
      kind: "count" as const,
      unit: "pages",
      targetValue: 20,
      targetPeriod: "day" as const,
      sortOrder: 2,
    },
    {
      name: "Meditation",
      icon: "brain",
      areaId: areaByName.get("Health")?.id ?? null,
      kind: "bool" as const,
      unit: "",
      targetValue: 1,
      targetPeriod: "day" as const,
      sortOrder: 3,
    },
  ];

  for (const tracker of seedTrackers) {
    targetDb.insert(trackers).values(tracker).onConflictDoNothing().run();
  }

  // Default daily quest template
  const existingTemplates = targetDb
    .select()
    .from(questTemplates)
    .where(eq(questTemplates.title, "Daily Quest"))
    .all();
  if (existingTemplates.length === 0) {
    targetDb
      .insert(questTemplates)
      .values({
        kind: "daily",
        title: "Daily Quest",
        requirements: DAILY_QUEST_REQUIREMENTS,
        rewardXp: 150,
        active: true,
        sortOrder: 1,
      })
      .run();
  }

  // Default settings
  for (const setting of DEFAULT_SETTINGS) {
    targetDb.insert(settings).values(setting).onConflictDoNothing().run();
  }

  const counts = {
    areas: targetDb.select().from(areas).all().length,
    financeCategories: targetDb.select().from(finCategories).all().length,
    exercises: targetDb.select().from(exercises).all().length,
    trackers: targetDb.select().from(trackers).all().length,
    questTemplates: targetDb.select().from(questTemplates).all().length,
    settings: targetDb.select().from(settings).all().length,
  };
  console.log("Seed complete:", counts);
}

/** Seeds defaults only on a fresh database; restarts leave user edits alone. */
const SEEDED_KEY = "system.seeded_at";

/**
 * Seeds defaults once per database. The flag keeps a user who later deletes
 * every area from getting the defaults back on the next restart.
 */
export function seedDefaultsOnFirstBoot(targetDb: AppDatabase = legacyDb): boolean {
  const flag = targetDb
    .select({ key: settings.key })
    .from(settings)
    .where(eq(settings.key, SEEDED_KEY))
    .all();
  if (flag.length > 0) return false;

  const existing = targetDb.select({ id: areas.id }).from(areas).all();
  const seeded = existing.length === 0;
  if (seeded) seedDefaults(targetDb);
  targetDb
    .insert(settings)
    .values({ key: SEEDED_KEY, value: new Date().toISOString() })
    .onConflictDoNothing()
    .run();
  return seeded;
}
