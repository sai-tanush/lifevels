import { sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
  type AnySQLiteColumn,
} from "drizzle-orm/sqlite-core";
import { AREA_COLOR_NAMES } from "../../lib/area-colors";

/* -------------------------------------------------------------------------- */
/* Shared column helpers                                                      */
/* -------------------------------------------------------------------------- */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

/* -------------------------------------------------------------------------- */
/* Enums (as const tuples, shared with app code via $infer)                   */
/* -------------------------------------------------------------------------- */

export const GOAL_LEVELS = ["year", "quarter", "month", "week"] as const;
export const GOAL_STATUSES = ["active", "completed", "paused", "archived"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const TASK_STATUSES = ["todo", "in_progress", "done", "cancelled"] as const;
export const REVIEW_TYPES = ["week", "month", "quarter", "year"] as const;
export const TRACKER_KINDS = ["bool", "count", "duration", "number"] as const;
export const TRACKER_PERIODS = ["day", "week", "month"] as const;
export const TRACKER_DIRECTIONS = ["at_least", "at_most"] as const;
export const LEARNING_ITEM_TYPES = ["course", "book", "topic", "project"] as const;
export const LEARNING_STATUSES = ["planned", "in_progress", "completed", "dropped"] as const;
export const FIN_TYPES = ["income", "expense"] as const;
export const RECURRING_FREQUENCIES = ["daily", "weekly", "monthly", "yearly"] as const;
export const FIN_ACCOUNT_TYPES = [
  "savings",
  "current",
  "credit_card",
  "cash",
  "wallet",
  "other",
] as const;
export const POCKET_OWNERSHIPS = ["mine", "others"] as const;
export const CATEGORIZE_MATCHES = ["contains", "starts_with"] as const;
export const MUSCLE_GROUPS = [
  "chest",
  "back",
  "legs",
  "shoulders",
  "arms",
  "core",
  "cardio",
  "full_body",
  "mobility",
] as const;
export const GYM_STATS = ["STR", "AGI", "VIT", "END"] as const;
export const WORKOUT_TYPES = ["strength", "cardio", "sport", "mobility", "mixed", "other"] as const;
export const QUEST_KINDS = ["daily", "dungeon", "weekly"] as const;
export const QUEST_STATUSES = ["active", "cleared", "failed"] as const;
export const JOB_RUN_STATUSES = ["running", "success", "error", "skipped"] as const;
export const ALERT_STATUSES = ["pending", "accepted", "ignored"] as const;

export type GoalLevel = (typeof GOAL_LEVELS)[number];
export type GoalStatus = (typeof GOAL_STATUSES)[number];
export type TaskPriority = (typeof TASK_PRIORITIES)[number];
export type TaskStatus = (typeof TASK_STATUSES)[number];
export type TrackerKind = (typeof TRACKER_KINDS)[number];
export type TrackerPeriod = (typeof TRACKER_PERIODS)[number];
export type TrackerDirection = (typeof TRACKER_DIRECTIONS)[number];
export type FinType = (typeof FIN_TYPES)[number];
export type FinAccountType = (typeof FIN_ACCOUNT_TYPES)[number];
export type PocketOwnership = (typeof POCKET_OWNERSHIPS)[number];
export type CategorizeMatch = (typeof CATEGORIZE_MATCHES)[number];
export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
export type GymStat = (typeof GYM_STATS)[number];
export type QuestKind = (typeof QUEST_KINDS)[number];
export type QuestStatus = (typeof QUEST_STATUSES)[number];
export type AlertStatus = (typeof ALERT_STATUSES)[number];

/* -------------------------------------------------------------------------- */
/* JSON payload shapes                                                        */
/* -------------------------------------------------------------------------- */

export type QuestRequirement = {
  exercise: string;
  target: number;
  unit: "reps" | "sec" | "km" | "min" | string;
};
export type ReviewAnswers = Record<string, string>;
export type IntegrationSettings = Record<string, unknown>;
export type TrackerLogMeta = {
  durationMin?: number;
  matchesPlayed?: number;
  matchesWon?: number;
  /** 1–5 */
  intensity?: number;
};

/* -------------------------------------------------------------------------- */
/* Core planning                                                              */
/* -------------------------------------------------------------------------- */

export const areas = sqliteTable(
  "areas",
  {
    id: id(),
    name: text("name").notNull(),
    icon: text("icon").notNull().default("circle"),
    color: text("color", { enum: AREA_COLOR_NAMES }).notNull().default("gray"),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("areas_name_unique").on(t.name)],
);

export const goals = sqliteTable(
  "goals",
  {
    id: id(),
    title: text("title").notNull(),
    description: text("description"),
    areaId: text("area_id").references(() => areas.id, { onDelete: "set null" }),
    level: text("level", { enum: GOAL_LEVELS }).notNull(),
    parentId: text("parent_id").references((): AnySQLiteColumn => goals.id, {
      onDelete: "cascade",
    }),
    periodStart: text("period_start").notNull(),
    periodEnd: text("period_end").notNull(),
    status: text("status", { enum: GOAL_STATUSES }).notNull().default("active"),
    targetValue: real("target_value"),
    unit: text("unit"),
    /** Optional metric binding, e.g. "gym.sessions.count", "finance.savings.total". */
    metricSource: text("metric_source"),
    /** 0–100 manual progress, used when the goal is not metric-bound. */
    manualProgress: integer("manual_progress").notNull().default(0),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("goals_area_idx").on(t.areaId),
    index("goals_parent_idx").on(t.parentId),
    index("goals_level_idx").on(t.level),
    index("goals_period_idx").on(t.periodStart, t.periodEnd),
    index("goals_status_idx").on(t.status),
  ],
);

export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    description: text("description"),
    goalId: text("goal_id").references(() => goals.id, { onDelete: "set null" }),
    areaId: text("area_id").references(() => areas.id, { onDelete: "set null" }),
    priority: text("priority", { enum: TASK_PRIORITIES }).notNull().default("medium"),
    dueDate: text("due_date"),
    status: text("status", { enum: TASK_STATUSES }).notNull().default("todo"),
    doneAt: integer("done_at", { mode: "timestamp_ms" }),
    /** Optional RFC 5545-style recurrence rule (E15.3), e.g. "FREQ=WEEKLY;BYDAY=MO,WE". */
    recurrenceRule: text("recurrence_rule"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tasks_goal_idx").on(t.goalId),
    index("tasks_area_idx").on(t.areaId),
    index("tasks_status_idx").on(t.status),
    index("tasks_due_date_idx").on(t.dueDate),
    index("tasks_recurrence_idx").on(t.recurrenceRule),
  ],
);

export const dailyEntries = sqliteTable("daily_entries", {
  date: text("date").primaryKey(),
  /** Top 3 priorities for the day. */
  top3: text("top3", { mode: "json" })
    .$type<string[]>()
    .notNull()
    .default(sql`'[]'`),
  mood: integer("mood"),
  energy: integer("energy"),
  journal: text("journal"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const wins = sqliteTable(
  "wins",
  {
    id: id(),
    date: text("date").notNull(),
    text: text("text").notNull(),
    areaId: text("area_id").references(() => areas.id, { onDelete: "set null" }),
    createdAt: createdAt(),
  },
  (t) => [index("wins_date_idx").on(t.date), index("wins_area_idx").on(t.areaId)],
);

export const reviews = sqliteTable(
  "reviews",
  {
    id: id(),
    type: text("type", { enum: REVIEW_TYPES }).notNull(),
    periodStart: text("period_start").notNull(),
    periodEnd: text("period_end").notNull(),
    answers: text("answers", { mode: "json" })
      .$type<ReviewAnswers>()
      .notNull()
      .default(sql`'{}'`),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("reviews_type_period_unique").on(t.type, t.periodStart),
    index("reviews_period_idx").on(t.periodStart, t.periodEnd),
  ],
);

/* -------------------------------------------------------------------------- */
/* Generic trackers (hobbies / habits)                                        */
/* -------------------------------------------------------------------------- */

export const trackers = sqliteTable(
  "trackers",
  {
    id: id(),
    name: text("name").notNull(),
    icon: text("icon").notNull().default("activity"),
    areaId: text("area_id").references(() => areas.id, { onDelete: "set null" }),
    kind: text("kind", { enum: TRACKER_KINDS }).notNull(),
    unit: text("unit").notNull().default(""),
    targetValue: real("target_value"),
    targetPeriod: text("target_period", { enum: TRACKER_PERIODS }).notNull().default("day"),
    /* Screen-time phase 1: at_most turns a tracker into a daily (or period) limit. Null = at_least. */
    targetDirection: text("target_direction", { enum: TRACKER_DIRECTIONS }).default("at_least"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("trackers_name_unique").on(t.name),
    index("trackers_area_idx").on(t.areaId),
    index("trackers_active_idx").on(t.active),
  ],
);

export const trackerLogs = sqliteTable(
  "tracker_logs",
  {
    id: id(),
    trackerId: text("tracker_id")
      .notNull()
      .references(() => trackers.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    /** Numeric value: 1/0 for bool, count, minutes or number. */
    value: real("value").notNull(),
    note: text("note"),
    /** Structured extras for presets such as Badminton (matches, intensity). */
    meta: text("meta", { mode: "json" }).$type<TrackerLogMeta>(),
    createdAt: createdAt(),
  },
  (t) => [
    index("tracker_logs_tracker_date_idx").on(t.trackerId, t.date),
    index("tracker_logs_date_idx").on(t.date),
  ],
);

/* -------------------------------------------------------------------------- */
/* Body                                                                       */
/* -------------------------------------------------------------------------- */

export const bodyMetrics = sqliteTable(
  "body_metrics",
  {
    id: id(),
    date: text("date").notNull(),
    weight: real("weight"),
    bodyFat: real("body_fat"),
    waist: real("waist"),
    chest: real("chest"),
    arm: real("arm"),
    sleepHours: real("sleep_hours"),
    steps: integer("steps"),
    note: text("note"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("body_metrics_date_unique").on(t.date)],
);

/* -------------------------------------------------------------------------- */
/* Learning                                                                   */
/* -------------------------------------------------------------------------- */

export const learningFields = sqliteTable(
  "learning_fields",
  {
    id: id(),
    name: text("name").notNull(),
    icon: text("icon").notNull().default("book-open"),
    color: text("color", { enum: AREA_COLOR_NAMES }).notNull().default("blue"),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("learning_fields_name_unique").on(t.name)],
);

export const learningItems = sqliteTable(
  "learning_items",
  {
    id: id(),
    fieldId: text("field_id")
      .notNull()
      .references(() => learningFields.id, { onDelete: "cascade" }),
    type: text("type", { enum: LEARNING_ITEM_TYPES }).notNull(),
    title: text("title").notNull(),
    status: text("status", { enum: LEARNING_STATUSES }).notNull().default("planned"),
    progressPct: integer("progress_pct").notNull().default(0),
    url: text("url"),
    notes: text("notes"),
    startedAt: text("started_at"),
    finishedAt: text("finished_at"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("learning_items_field_idx").on(t.fieldId),
    index("learning_items_status_idx").on(t.status),
    index("learning_items_type_idx").on(t.type),
  ],
);

export const learningSessions = sqliteTable(
  "learning_sessions",
  {
    id: id(),
    /** Null for sessions logged against a field directly (no specific item). */
    itemId: text("item_id").references(() => learningItems.id, { onDelete: "cascade" }),
    /** The field studied; derived from the item when one is chosen. */
    fieldId: text("field_id").references(() => learningFields.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    minutes: integer("minutes").notNull(),
    notes: text("notes"),
    createdAt: createdAt(),
  },
  (t) => [
    index("learning_sessions_item_idx").on(t.itemId),
    index("learning_sessions_field_idx").on(t.fieldId),
    index("learning_sessions_date_idx").on(t.date),
  ],
);

export const learningNotes = sqliteTable(
  "learning_notes",
  {
    id: id(),
    date: text("date").notNull(),
    fieldId: text("field_id").references(() => learningFields.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("learning_notes_date_idx").on(t.date),
    index("learning_notes_field_idx").on(t.fieldId),
  ],
);

/* -------------------------------------------------------------------------- */
/* Finance (amounts in integer paise)                                         */
/* -------------------------------------------------------------------------- */

export const finCategories = sqliteTable(
  "fin_categories",
  {
    id: id(),
    name: text("name").notNull(),
    type: text("type", { enum: FIN_TYPES }).notNull(),
    icon: text("icon").notNull().default("circle"),
    color: text("color", { enum: AREA_COLOR_NAMES }).notNull().default("gray"),
    sortOrder: integer("sort_order").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("fin_categories_name_type_unique").on(t.name, t.type),
    index("fin_categories_type_idx").on(t.type),
  ],
);

export const categorizeRules = sqliteTable(
  "categorize_rules",
  {
    id: id(),
    pattern: text("pattern").notNull(),
    match: text("match", { enum: CATEGORIZE_MATCHES }).notNull().default("contains"),
    categoryId: text("category_id")
      .notNull()
      .references(() => finCategories.id, { onDelete: "cascade" }),
    priority: integer("priority").notNull().default(100),
    createdAt: createdAt(),
  },
  (t) => [
    index("categorize_rules_category_idx").on(t.categoryId),
    index("categorize_rules_priority_idx").on(t.priority),
  ],
);

export const recurringTransactions = sqliteTable(
  "recurring_transactions",
  {
    id: id(),
    name: text("name").notNull(),
    type: text("type", { enum: FIN_TYPES }).notNull(),
    amountPaise: integer("amount_paise").notNull(),
    categoryId: text("category_id").references(() => finCategories.id, { onDelete: "set null" }),
    frequency: text("frequency", { enum: RECURRING_FREQUENCIES }).notNull().default("monthly"),
    dayOfMonth: integer("day_of_month"),
    startDate: text("start_date").notNull(),
    endDate: text("end_date"),
    account: text("account"),
    accountId: text("account_id").references((): AnySQLiteColumn => finAccounts.id, {
      onDelete: "set null",
    }),
    pocketId: text("pocket_id").references((): AnySQLiteColumn => finPockets.id, {
      onDelete: "set null",
    }),
    /** When set, each occurrence is a transfer into this holding instead of a transaction. */
    holdingId: text("holding_id").references((): AnySQLiteColumn => invHoldings.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    lastRunDate: text("last_run_date"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("recurring_tx_category_idx").on(t.categoryId),
    index("recurring_tx_active_idx").on(t.active),
  ],
);

export const transactions = sqliteTable(
  "transactions",
  {
    id: id(),
    date: text("date").notNull(),
    /** Always a positive integer amount in paise; `type` carries the direction. */
    amountPaise: integer("amount_paise").notNull(),
    type: text("type", { enum: FIN_TYPES }).notNull(),
    categoryId: text("category_id").references(() => finCategories.id, { onDelete: "set null" }),
    /** Legacy free-text label; kept in sync with the linked account's name. */
    account: text("account"),
    accountId: text("account_id").references((): AnySQLiteColumn => finAccounts.id, {
      onDelete: "set null",
    }),
    pocketId: text("pocket_id").references((): AnySQLiteColumn => finPockets.id, {
      onDelete: "set null",
    }),
    note: text("note"),
    recurringId: text("recurring_id").references(() => recurringTransactions.id, {
      onDelete: "set null",
    }),
    importKey: text("import_key"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("transactions_date_idx").on(t.date),
    index("transactions_category_idx").on(t.categoryId),
    index("transactions_type_idx").on(t.type),
    index("transactions_recurring_idx").on(t.recurringId),
    index("transactions_account_idx").on(t.accountId),
    index("transactions_pocket_idx").on(t.pocketId),
    uniqueIndex("transactions_import_key_unique").on(t.importKey),
  ],
);

export const budgets = sqliteTable(
  "budgets",
  {
    id: id(),
    categoryId: text("category_id")
      .notNull()
      .references(() => finCategories.id, { onDelete: "cascade" }),
    /** "YYYY-MM" */
    month: text("month").notNull(),
    limitPaise: integer("limit_paise").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("budgets_category_month_unique").on(t.categoryId, t.month),
    index("budgets_month_idx").on(t.month),
  ],
);

/* -------------------------------------------------------------------------- */
/* Accounts, pockets, transfers and investments                               */
/* -------------------------------------------------------------------------- */

/**
 * A real place money sits: a bank account, credit card, cash or wallet.
 * Balance = opening + income − expense + transfers in − transfers out.
 * Credit cards go negative as you spend; the negative part is a liability.
 */
export const finAccounts = sqliteTable(
  "fin_accounts",
  {
    id: id(),
    name: text("name").notNull(),
    type: text("type", { enum: FIN_ACCOUNT_TYPES }).notNull().default("savings"),
    institution: text("institution"),
    last4: text("last4"),
    openingBalancePaise: integer("opening_balance_paise").notNull().default(0),
    /** Balance is counted from this date; earlier activity is in the opening balance. */
    openingDate: text("opening_date").notNull(),
    color: text("color", { enum: AREA_COLOR_NAMES }).notNull().default("gray"),
    note: text("note"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("fin_accounts_name_unique").on(t.name)],
);

/**
 * A named part of an account's balance, e.g. "Friends trip fund" held for
 * others inside a savings account. Whatever no pocket claims is unassigned.
 */
export const finPockets = sqliteTable(
  "fin_pockets",
  {
    id: id(),
    accountId: text("account_id")
      .notNull()
      .references(() => finAccounts.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    ownership: text("ownership", { enum: POCKET_OWNERSHIPS }).notNull().default("mine"),
    /** Amount set aside from the account when the pocket was created. */
    openingPaise: integer("opening_paise").notNull().default(0),
    note: text("note"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("fin_pockets_account_name_unique").on(t.accountId, t.name),
    index("fin_pockets_account_idx").on(t.accountId),
  ],
);

/** Something you invest in: a mutual fund/SIP, stock, FD, PPF, gold… */
export const invHoldings = sqliteTable(
  "inv_holdings",
  {
    id: id(),
    name: text("name").notNull(),
    /** Free text so new kinds can be added; suggestions live in src/lib/investments.ts. */
    type: text("type").notNull().default("mutual_fund"),
    platform: text("platform"),
    startDate: text("start_date"),
    note: text("note"),
    /** AMFI scheme code from a CAS statement; used by the optional daily NAV refresh. */
    amfiCode: text("amfi_code"),
    archived: integer("archived", { mode: "boolean" }).notNull().default(false),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("inv_holdings_type_idx").on(t.type)],
);

/** Current value of a holding as of a date, entered by hand. */
export const invValuations = sqliteTable(
  "inv_valuations",
  {
    id: id(),
    holdingId: text("holding_id")
      .notNull()
      .references(() => invHoldings.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    valuePaise: integer("value_paise").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("inv_valuations_holding_date_unique").on(t.holdingId, t.date)],
);

/**
 * Money moving between your own places. Never income or expense.
 * Each side is an account (optionally a pocket in it), a holding, or empty.
 * An empty source means money that was already yours outside the app
 * (e.g. investments made before you started tracking).
 */
export const finTransfers = sqliteTable(
  "fin_transfers",
  {
    id: id(),
    date: text("date").notNull(),
    /** Always positive. */
    amountPaise: integer("amount_paise").notNull(),
    fromAccountId: text("from_account_id").references(() => finAccounts.id, {
      onDelete: "cascade",
    }),
    fromPocketId: text("from_pocket_id").references(() => finPockets.id, {
      onDelete: "set null",
    }),
    fromHoldingId: text("from_holding_id").references(() => invHoldings.id, {
      onDelete: "cascade",
    }),
    toAccountId: text("to_account_id").references(() => finAccounts.id, { onDelete: "cascade" }),
    toPocketId: text("to_pocket_id").references(() => finPockets.id, { onDelete: "set null" }),
    toHoldingId: text("to_holding_id").references(() => invHoldings.id, { onDelete: "cascade" }),
    note: text("note"),
    /** CAS dedupe key (folio + date + amount + units); null for ordinary transfers. */
    importKey: text("import_key"),
    recurringId: text("recurring_id").references(() => recurringTransactions.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("fin_transfers_date_idx").on(t.date),
    index("fin_transfers_from_account_idx").on(t.fromAccountId),
    index("fin_transfers_to_account_idx").on(t.toAccountId),
    index("fin_transfers_from_holding_idx").on(t.fromHoldingId),
    index("fin_transfers_to_holding_idx").on(t.toHoldingId),
    index("fin_transfers_recurring_idx").on(t.recurringId),
    uniqueIndex("fin_transfers_import_key_unique").on(t.importKey),
  ],
);

export const savingsGoals = sqliteTable("savings_goals", {
  id: id(),
  name: text("name").notNull(),
  targetPaise: integer("target_paise").notNull(),
  deadline: text("deadline"),
  note: text("note"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const savingsEntries = sqliteTable(
  "savings_entries",
  {
    id: id(),
    goalId: text("goal_id")
      .notNull()
      .references(() => savingsGoals.id, { onDelete: "cascade" }),
    date: text("date").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    note: text("note"),
    createdAt: createdAt(),
  },
  (t) => [
    index("savings_entries_goal_idx").on(t.goalId),
    index("savings_entries_date_idx").on(t.date),
  ],
);

/* -------------------------------------------------------------------------- */
/* Gym / Hunter System                                                        */
/* -------------------------------------------------------------------------- */

export const exercises = sqliteTable(
  "exercises",
  {
    id: id(),
    name: text("name").notNull(),
    muscleGroup: text("muscle_group", { enum: MUSCLE_GROUPS }).notNull(),
    stat: text("stat", { enum: GYM_STATS }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("exercises_name_unique").on(t.name),
    index("exercises_muscle_group_idx").on(t.muscleGroup),
    index("exercises_stat_idx").on(t.stat),
  ],
);

export const workouts = sqliteTable(
  "workouts",
  {
    id: id(),
    date: text("date").notNull(),
    type: text("type", { enum: WORKOUT_TYPES }).notNull().default("strength"),
    durationMin: integer("duration_min"),
    notes: text("notes"),
    xpAwarded: integer("xp_awarded").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("workouts_date_idx").on(t.date), index("workouts_type_idx").on(t.type)],
);

export const workoutSets = sqliteTable(
  "workout_sets",
  {
    id: id(),
    workoutId: text("workout_id")
      .notNull()
      .references(() => workouts.id, { onDelete: "cascade" }),
    exerciseId: text("exercise_id").references(() => exercises.id, { onDelete: "set null" }),
    setNo: integer("set_no").notNull(),
    reps: integer("reps"),
    weightKg: real("weight_kg"),
    durationSec: integer("duration_sec"),
    distanceKm: real("distance_km"),
    createdAt: createdAt(),
  },
  (t) => [
    index("workout_sets_workout_idx").on(t.workoutId),
    index("workout_sets_exercise_idx").on(t.exerciseId),
  ],
);

export const personalRecords = sqliteTable(
  "personal_records",
  {
    id: id(),
    exerciseId: text("exercise_id")
      .notNull()
      .references(() => exercises.id, { onDelete: "cascade" }),
    /** e.g. "weight", "reps", "duration", "distance" */
    metric: text("metric").notNull(),
    value: real("value").notNull(),
    date: text("date").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("personal_records_exercise_metric_unique").on(t.exerciseId, t.metric),
    index("personal_records_date_idx").on(t.date),
  ],
);

export const quests = sqliteTable(
  "quests",
  {
    id: id(),
    date: text("date").notNull(),
    kind: text("kind", { enum: QUEST_KINDS }).notNull().default("daily"),
    title: text("title").notNull(),
    requirements: text("requirements", { mode: "json" })
      .$type<QuestRequirement[]>()
      .notNull()
      .default(sql`'[]'`),
    /** Manual increments per requirement (same order as `requirements`); auto progress is computed from sets. */
    manualProgress: text("manual_progress", { mode: "json" })
      .$type<number[]>()
      .notNull()
      .default(sql`'[]'`),
    status: text("status", { enum: QUEST_STATUSES }).notNull().default("active"),
    rewardXp: integer("reward_xp").notNull().default(0),
    penaltyXp: integer("penalty_xp").notNull().default(0),
    clearedAt: integer("cleared_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("quests_date_idx").on(t.date),
    index("quests_status_idx").on(t.status),
    index("quests_kind_idx").on(t.kind),
  ],
);

export const questTemplates = sqliteTable(
  "quest_templates",
  {
    id: id(),
    kind: text("kind", { enum: QUEST_KINDS }).notNull().default("daily"),
    title: text("title").notNull(),
    requirements: text("requirements", { mode: "json" })
      .$type<QuestRequirement[]>()
      .notNull()
      .default(sql`'[]'`),
    rewardXp: integer("reward_xp").notNull().default(0),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    sortOrder: integer("sort_order").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("quest_templates_kind_idx").on(t.kind),
    index("quest_templates_active_idx").on(t.active),
  ],
);

/* -------------------------------------------------------------------------- */
/* Gamification (shared)                                                      */
/* -------------------------------------------------------------------------- */

export const xpEvents = sqliteTable(
  "xp_events",
  {
    id: id(),
    ts: integer("ts", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    module: text("module").notNull(),
    sourceId: text("source_id"),
    xp: integer("xp").notNull(),
    stat: text("stat", { enum: GYM_STATS }),
    reason: text("reason"),
  },
  (t) => [
    index("xp_events_ts_idx").on(t.ts),
    index("xp_events_module_idx").on(t.module),
    index("xp_events_stat_idx").on(t.stat),
  ],
);

export const achievements = sqliteTable(
  "achievements",
  {
    id: id(),
    key: text("key").notNull(),
    unlockedAt: integer("unlocked_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("achievements_key_unique").on(t.key)],
);

/* -------------------------------------------------------------------------- */
/* Integrations                                                               */
/* -------------------------------------------------------------------------- */

export const integrations = sqliteTable("integrations", {
  provider: text("provider").primaryKey(),
  tokensEncrypted: text("tokens_encrypted"),
  settings: text("settings", { mode: "json" }).$type<IntegrationSettings>(),
  updatedAt: updatedAt(),
});

/**
 * Bank alert emails pulled from Gmail and waiting for review. Only parsed
 * fields are stored here; the email body itself is never persisted.
 */
export const alertInbox = sqliteTable(
  "alert_inbox",
  {
    id: id(),
    messageId: text("message_id").notNull(),
    receivedAt: integer("received_at", { mode: "timestamp_ms" }).notNull(),
    /** Parsed transaction date; null for an unreadable alert. */
    txnDate: text("txn_date"),
    bank: text("bank"),
    sender: text("sender").notNull().default(""),
    accountId: text("account_id").references(() => finAccounts.id, { onDelete: "set null" }),
    amountPaise: integer("amount_paise"),
    type: text("type", { enum: FIN_TYPES }),
    narration: text("narration").notNull(),
    reference: text("reference"),
    categoryId: text("category_id").references(() => finCategories.id, { onDelete: "set null" }),
    status: text("status", { enum: ALERT_STATUSES }).notNull().default("pending"),
    transactionId: text("transaction_id"),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("alert_inbox_message_id_unique").on(t.messageId),
    index("alert_inbox_status_idx").on(t.status),
    index("alert_inbox_sender_idx").on(t.sender),
    index("alert_inbox_received_idx").on(t.receivedAt),
  ],
);

export const calendarEventsCache = sqliteTable(
  "calendar_events_cache",
  {
    id: id(),
    externalId: text("external_id"),
    start: integer("start", { mode: "timestamp_ms" }).notNull(),
    end: integer("end", { mode: "timestamp_ms" }),
    title: text("title").notNull(),
    source: text("source").notNull().default("google"),
    allDay: integer("all_day", { mode: "boolean" }).notNull().default(false),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("calendar_events_start_idx").on(t.start),
    index("calendar_events_source_idx").on(t.source),
  ],
);

/* -------------------------------------------------------------------------- */
/* Settings & vision                                                          */
/* -------------------------------------------------------------------------- */

export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

export const vision = sqliteTable(
  "vision",
  {
    id: id(),
    year: integer("year").notNull(),
    /** Null for the overall year theme; set for per-area vision statements. */
    areaId: text("area_id").references(() => areas.id, { onDelete: "set null" }),
    /** One-line theme for the year (used on the overall row). */
    theme: text("theme"),
    statement: text("statement"),
    updatedAt: updatedAt(),
  },
  (t) => [index("vision_year_idx").on(t.year), index("vision_area_idx").on(t.areaId)],
);

/* -------------------------------------------------------------------------- */
/* Platform: job runs, push subscriptions, reminder settings                  */
/* -------------------------------------------------------------------------- */

export const jobRuns = sqliteTable(
  "job_runs",
  {
    id: id(),
    jobName: text("job_name").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    status: text("status", { enum: JOB_RUN_STATUSES }).notNull().default("running"),
    message: text("message"),
    durationMs: integer("duration_ms"),
  },
  (t) => [
    index("job_runs_job_name_idx").on(t.jobName),
    index("job_runs_started_at_idx").on(t.startedAt),
  ],
);

export const pushSubscriptions = sqliteTable(
  "push_subscriptions",
  {
    id: id(),
    endpoint: text("endpoint").notNull(),
    p256dh: text("p256dh").notNull(),
    auth: text("auth").notNull(),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("push_subscriptions_endpoint_unique").on(t.endpoint)],
);

export const reminderSettings = sqliteTable("reminder_settings", {
  key: text("key").primaryKey(),
  enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
  /** "HH:MM" in Asia/Kolkata. */
  time: text("time").notNull(),
  lastSentDate: text("last_sent_date"),
  updatedAt: updatedAt(),
});

/* -------------------------------------------------------------------------- */
/* Integrations: Strava imported activities                                  */
/* -------------------------------------------------------------------------- */

export const externalActivities = sqliteTable(
  "external_activities",
  {
    id: id(),
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull(),
    kind: text("kind").notNull(),
    startedAt: integer("started_at", { mode: "timestamp_ms" }).notNull(),
    durationSec: integer("duration_sec").notNull(),
    distanceM: real("distance_m"),
    calories: real("calories"),
    avgHr: real("avg_hr"),
    title: text("title"),
    rawType: text("raw_type"),
    workoutId: text("workout_id").references(() => workouts.id, { onDelete: "set null" }),
    trackerLogId: text("tracker_log_id").references(() => trackerLogs.id, {
      onDelete: "set null",
    }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("external_activities_provider_external_unique").on(t.provider, t.externalId),
    index("external_activities_provider_started_idx").on(t.provider, t.startedAt),
    index("external_activities_workout_idx").on(t.workoutId),
    index("external_activities_tracker_log_idx").on(t.trackerLogId),
  ],
);

/* -------------------------------------------------------------------------- */
/* Inferred row types                                                         */
/* -------------------------------------------------------------------------- */

export type Area = typeof areas.$inferSelect;
export type Goal = typeof goals.$inferSelect;
export type Task = typeof tasks.$inferSelect;
export type DailyEntry = typeof dailyEntries.$inferSelect;
export type Win = typeof wins.$inferSelect;
export type Review = typeof reviews.$inferSelect;
export type Tracker = typeof trackers.$inferSelect;
export type TrackerLog = typeof trackerLogs.$inferSelect;
export type BodyMetric = typeof bodyMetrics.$inferSelect;
export type LearningField = typeof learningFields.$inferSelect;
export type LearningItem = typeof learningItems.$inferSelect;
export type LearningSession = typeof learningSessions.$inferSelect;
export type LearningNote = typeof learningNotes.$inferSelect;
export type FinCategory = typeof finCategories.$inferSelect;
export type CategorizeRuleRow = typeof categorizeRules.$inferSelect;
export type RecurringTransaction = typeof recurringTransactions.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type SavingsGoal = typeof savingsGoals.$inferSelect;
export type SavingsEntry = typeof savingsEntries.$inferSelect;
export type FinAccount = typeof finAccounts.$inferSelect;
export type FinPocket = typeof finPockets.$inferSelect;
export type FinTransfer = typeof finTransfers.$inferSelect;
export type InvHolding = typeof invHoldings.$inferSelect;
export type InvValuation = typeof invValuations.$inferSelect;
export type Exercise = typeof exercises.$inferSelect;
export type Workout = typeof workouts.$inferSelect;
export type WorkoutSet = typeof workoutSets.$inferSelect;
export type PersonalRecord = typeof personalRecords.$inferSelect;
export type Quest = typeof quests.$inferSelect;
export type QuestTemplate = typeof questTemplates.$inferSelect;
export type XpEvent = typeof xpEvents.$inferSelect;
export type Achievement = typeof achievements.$inferSelect;
export type Integration = typeof integrations.$inferSelect;
export type CalendarEventCache = typeof calendarEventsCache.$inferSelect;
export type Setting = typeof settings.$inferSelect;
export type Vision = typeof vision.$inferSelect;
export type JobRun = typeof jobRuns.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
export type ReminderSetting = typeof reminderSettings.$inferSelect;
export type ExternalActivity = typeof externalActivities.$inferSelect;
export type AlertInboxRow = typeof alertInbox.$inferSelect;

/* -------------------------------------------------------------------------- */
/* Agent actions                                                              */
/* -------------------------------------------------------------------------- */

export const AGENT_ACTION_SOURCES = ["chat", "mcp", "api"] as const;
export const AGENT_ACTION_STATUSES = [
  "proposed",
  "applying",
  "applied",
  "rejected",
  "undoing",
  "undone",
  "failed",
  "expired",
] as const;

export type AgentActionSource = (typeof AGENT_ACTION_SOURCES)[number];
export type AgentActionStatus = (typeof AGENT_ACTION_STATUSES)[number];
export type AgentActionPreview = {
  title: string;
  lines: string[];
  risk: "read" | "write" | "money";
  /** Slots that were filled with a safe assumption (e.g. ["category"]). */
  assumed?: string[];
  /** Server-corrected fields (e.g. ["direction"]). */
  corrected?: string[];
};

/** One proposed, applied, rejected, undone or failed agent tool call (per user). */
export const agentActions = sqliteTable(
  "agent_actions",
  {
    id: id(),
    source: text("source", { enum: AGENT_ACTION_SOURCES }).notNull(),
    requestText: text("request_text"),
    tool: text("tool").notNull(),
    inputJson: text("input_json", { mode: "json" })
      .$type<Record<string, unknown>>()
      .notNull(),
    previewJson: text("preview_json", { mode: "json" })
      .$type<AgentActionPreview | Record<string, never>>()
      .notNull()
      .default(sql`'{}'`),
    resultJson: text("result_json", { mode: "json" }).$type<Record<string, unknown> | null>(),
    status: text("status", { enum: AGENT_ACTION_STATUSES }).notNull().default("proposed"),
    fingerprint: text("fingerprint").notNull(),
    undoJson: text("undo_json", { mode: "json" }).$type<unknown>(),
    tokenId: text("token_id"),
    /** Set for a proposal created from a bank alert (suggested entry). */
    alertId: text("alert_id"),
    /** True when the action was run automatically instead of waiting for confirmation. */
    autoApplied: integer("auto_applied", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    appliedAt: integer("applied_at", { mode: "timestamp_ms" }),
    claimStartedAt: integer("claim_started_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("agent_actions_status_created_idx").on(t.status, t.createdAt),
    index("agent_actions_fingerprint_idx").on(t.fingerprint),
    index("agent_actions_alert_idx").on(t.alertId),
  ],
);

export type AgentActionRow = typeof agentActions.$inferSelect;
export type NewAgentActionRow = typeof agentActions.$inferInsert;

/* -------------------------------------------------------------------------- */
/* In-app agent chat                                                          */
/* -------------------------------------------------------------------------- */

export const AGENT_MESSAGE_ROLES = ["user", "assistant"] as const;
export type AgentMessageRole = (typeof AGENT_MESSAGE_ROLES)[number];

export type AgentMessageAsk = {
  question: string;
  options?: string[];
  field?: string;
};

/** Structured metadata for an assistant message (e.g. questions asked with ask_user). */
export type AgentMessageMeta = {
  asks?: AgentMessageAsk[];
  pending?: {
    /** Original user utterance that triggered the question (capped). */
    request: string;
    /** Field names or question snippets that were missing. */
    missing: string[];
  };
};

/** Lightweight chat history per conversation (last 50 messages, purged after 30 days). */
export const agentMessages = sqliteTable(
  "agent_messages",
  {
    id: id(),
    conversationId: text("conversation_id").notNull(),
    role: text("role", { enum: AGENT_MESSAGE_ROLES }).notNull(),
    content: text("content").notNull(),
    proposalIdsJson: text("proposal_ids_json", { mode: "json" })
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'`),
    /** Nullable structured meta (e.g. `{ asks: [...] }` from ask_user). */
    metaJson: text("meta_json", { mode: "json" }).$type<AgentMessageMeta | null>(),
    createdAt: createdAt(),
  },
  (t) => [
    index("agent_messages_conversation_idx").on(t.conversationId, t.createdAt),
    index("agent_messages_created_idx").on(t.createdAt),
  ],
);

/** Model calls made per local day, for the daily call cap. */
export const agentUsage = sqliteTable("agent_usage", {
  day: text("day").primaryKey(),
  calls: integer("calls").notNull().default(0),
});

export type AgentMessageRow = typeof agentMessages.$inferSelect;
export type NewAgentMessageRow = typeof agentMessages.$inferInsert;
export type AgentUsageRow = typeof agentUsage.$inferSelect;
