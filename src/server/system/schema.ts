import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

export const USER_ROLES = ["owner", "member"] as const;
export const USER_STATUSES = ["active", "disabled"] as const;

export type UserRole = (typeof USER_ROLES)[number];
export type UserStatus = (typeof USER_STATUSES)[number];

const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);

export const users = sqliteTable(
  "users",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    email: text("email").notNull(),
    name: text("name"),
    image: text("image"),
    dbPath: text("db_path").notNull(),
    role: text("role", { enum: USER_ROLES }).notNull().default("member"),
    status: text("status", { enum: USER_STATUSES }).notNull().default("active"),
    createdAt: createdAt(),
    lastLoginAt: integer("last_login_at", { mode: "timestamp_ms" }),
    emailVerifiedAt: integer("email_verified_at", { mode: "timestamp_ms" }),
    sessionVersion: integer("session_version").notNull().default(0),
    deletionScheduledAt: integer("deletion_scheduled_at", { mode: "timestamp_ms" }),
  },
  (t) => [uniqueIndex("users_email_unique").on(t.email)],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

/** Maps an external provider account (e.g. a Strava athlete) to a Lifevels user. */
export const externalIdentities = sqliteTable(
  "external_identities",
  {
    provider: text("provider").notNull(),
    externalId: text("external_id").notNull(),
    userId: text("user_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    primaryKey({ columns: [t.provider, t.externalId] }),
    index("external_identities_provider_user_idx").on(t.provider, t.userId),
  ],
);

export type ExternalIdentity = typeof externalIdentities.$inferSelect;

/** App-wide settings shared across users (e.g. the Strava webhook subscription id). */
export const systemSettings = sqliteTable("system_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: updatedAt(),
});

export type SystemSetting = typeof systemSettings.$inferSelect;

export const EMAIL_OUTBOX_STATUSES = ["pending", "sending", "sent", "failed", "dead"] as const;
export type EmailOutboxStatus = (typeof EMAIL_OUTBOX_STATUSES)[number];

/** Transactional email outbox (system-wide, never per-user). */
export const emailOutbox = sqliteTable(
  "email_outbox",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    toEmail: text("to_email").notNull(),
    template: text("template").notNull(),
    variablesJson: text("variables_json").notNull().default("{}"),
    userId: text("user_id"),
    status: text("status", { enum: EMAIL_OUTBOX_STATUSES }).notNull().default("pending"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: integer("next_attempt_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    lastError: text("last_error"),
    providerMessageId: text("provider_message_id"),
    createdAt: createdAt(),
    sentAt: integer("sent_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("email_outbox_status_next_idx").on(t.status, t.nextAttemptAt)],
);

export type EmailOutboxRow = typeof emailOutbox.$inferSelect;
export type NewEmailOutboxRow = typeof emailOutbox.$inferInsert;

export const AUTH_TOKEN_TYPES = ["verify_email", "password_reset"] as const;
export type AuthTokenType = (typeof AUTH_TOKEN_TYPES)[number];

/** A stored password credential (bcrypt). Users without a password have no row. */
export const userCredentials = sqliteTable("user_credentials", {
  userId: text("user_id").primaryKey(),
  passwordHash: text("password_hash").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export type UserCredential = typeof userCredentials.$inferSelect;
export type NewUserCredential = typeof userCredentials.$inferInsert;

/** One-time email links. Only the SHA-256 hash of a token is stored. */
export const authTokens = sqliteTable(
  "auth_tokens",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    type: text("type", { enum: AUTH_TOKEN_TYPES }).notNull(),
    tokenHash: text("token_hash").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    uniqueIndex("auth_tokens_token_hash_unique").on(t.tokenHash),
    index("auth_tokens_user_type_idx").on(t.userId, t.type),
    index("auth_tokens_expires_idx").on(t.expiresAt),
  ],
);

export type AuthTokenRow = typeof authTokens.$inferSelect;
export type NewAuthTokenRow = typeof authTokens.$inferInsert;

/** Fixed-window rate-limit counters for auth endpoints. */
export const authAttempts = sqliteTable(
  "auth_attempts",
  {
    key: text("key").primaryKey(),
    count: integer("count").notNull().default(0),
    windowStart: integer("window_start", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [index("auth_attempts_window_idx").on(t.windowStart)],
);

export type AuthAttemptRow = typeof authAttempts.$inferSelect;

/** Per-user bearer tokens for the agent HTTP API. Only the SHA-256 hash and a short prefix are stored. */
export const apiTokens = sqliteTable(
  "api_tokens",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    tokenHash: text("token_hash").notNull(),
    prefix: text("prefix").notNull(),
    scopesJson: text("scopes_json", { mode: "json" }).$type<string[]>().notNull(),
    autoApply: integer("auto_apply", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
    revokedAt: integer("revoked_at", { mode: "timestamp_ms" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    uniqueIndex("api_tokens_token_hash_unique").on(t.tokenHash),
    index("api_tokens_user_idx").on(t.userId),
  ],
);

export type ApiTokenRow = typeof apiTokens.$inferSelect;
export type NewApiTokenRow = typeof apiTokens.$inferInsert;

export const PRESENCE_DEVICES = ["desktop", "mobile"] as const;
export type PresenceDevice = (typeof PRESENCE_DEVICES)[number];

/** Last-seen metadata per user for the admin "online now" list (system DB only). */
export const userPresence = sqliteTable(
  "user_presence",
  {
    userId: text("user_id").primaryKey(),
    lastSeenAt: integer("last_seen_at", { mode: "timestamp_ms" }).notNull(),
    area: text("area").notNull(),
    device: text("device", { enum: PRESENCE_DEVICES }).notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [index("user_presence_last_seen_idx").on(t.lastSeenAt)],
);

export type UserPresenceRow = typeof userPresence.$inferSelect;
export type NewUserPresenceRow = typeof userPresence.$inferInsert;

export const LOGIN_METHODS = ["google", "password", "owner_password"] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];

export const LOGIN_REASONS = [
  "ok",
  "wrong_password",
  "unverified",
  "disabled",
  "deletion_due",
  "rate_limited",
  "not_allowed",
  "failed",
] as const;
export type LoginReason = (typeof LOGIN_REASONS)[number];

/** Outcome of every sign-in attempt, with only masked email and truncated IP. */
export const loginEvents = sqliteTable(
  "login_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id"),
    emailMasked: text("email_masked").notNull(),
    method: text("method", { enum: LOGIN_METHODS }).notNull(),
    success: integer("success", { mode: "boolean" }).notNull(),
    reason: text("reason", { enum: LOGIN_REASONS }).notNull(),
    ipTrunc: text("ip_trunc"),
    uaFamily: text("ua_family").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("login_events_created_idx").on(t.createdAt),
    index("login_events_success_created_idx").on(t.success, t.createdAt),
  ],
);

export type LoginEventRow = typeof loginEvents.$inferSelect;
export type NewLoginEventRow = typeof loginEvents.$inferInsert;

/** Append-only record of admin actions. Only insert and read helpers exist. */
export const adminAudit = sqliteTable(
  "admin_audit",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    actorId: text("actor_id").notNull(),
    action: text("action").notNull(),
    targetType: text("target_type").notNull(),
    targetId: text("target_id"),
    detailJson: text("detail_json").notNull().default("{}"),
    ipTrunc: text("ip_trunc"),
    createdAt: createdAt(),
  },
  (t) => [
    index("admin_audit_created_idx").on(t.createdAt),
    index("admin_audit_action_idx").on(t.action),
    index("admin_audit_target_idx").on(t.targetType, t.targetId),
  ],
);

export type AdminAuditRow = typeof adminAudit.$inferSelect;
export type NewAdminAuditRow = typeof adminAudit.$inferInsert;

/** Metadata-only activity events (never payloads or content). */
export const activityEvents = sqliteTable(
  "activity_events",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    area: text("area").notNull(),
    action: text("action").notNull(),
    createdAt: createdAt(),
  },
  (t) => [
    index("activity_events_user_created_idx").on(t.userId, t.createdAt),
    index("activity_events_created_idx").on(t.createdAt),
    index("activity_events_area_created_idx").on(t.area, t.createdAt),
  ],
);

export type ActivityEventRow = typeof activityEvents.$inferSelect;
export type NewActivityEventRow = typeof activityEvents.$inferInsert;

/** Rolled-up daily counts per user, day and area. */
export const activityDaily = sqliteTable(
  "activity_daily",
  {
    userId: text("user_id").notNull(),
    day: text("day").notNull(),
    area: text("area").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day, t.area] }),
    index("activity_daily_day_idx").on(t.day),
    index("activity_daily_area_day_idx").on(t.area, t.day),
  ],
);

export type ActivityDailyRow = typeof activityDaily.$inferSelect;
export type NewActivityDailyRow = typeof activityDaily.$inferInsert;

export const APP_ERROR_STATUSES = ["open", "resolved", "ignored"] as const;
export type AppErrorStatus = (typeof APP_ERROR_STATUSES)[number];

/** Redacted, grouped application errors. */
export const appErrors = sqliteTable(
  "app_errors",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    fingerprint: text("fingerprint").notNull(),
    source: text("source").notNull(),
    name: text("name").notNull(),
    messageRedacted: text("message_redacted").notNull(),
    stackRedacted: text("stack_redacted").notNull().default(""),
    count: integer("count").notNull().default(1),
    firstSeen: integer("first_seen", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    lastSeen: integer("last_seen", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    affectedUsers: integer("affected_users").notNull().default(0),
    status: text("status", { enum: APP_ERROR_STATUSES }).notNull().default("open"),
    resolvedAt: integer("resolved_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    uniqueIndex("app_errors_fingerprint_unique").on(t.fingerprint),
    index("app_errors_status_last_seen_idx").on(t.status, t.lastSeen),
    index("app_errors_last_seen_idx").on(t.lastSeen),
  ],
);

export type AppErrorRow = typeof appErrors.$inferSelect;
export type NewAppErrorRow = typeof appErrors.$inferInsert;

/** Capped per-error occurrence list (ids only, no error payloads). */
export const appErrorHits = sqliteTable(
  "app_error_hits",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    errorId: text("error_id").notNull(),
    userId: text("user_id"),
    at: integer("at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
  },
  (t) => [
    index("app_error_hits_error_at_idx").on(t.errorId, t.at),
    index("app_error_hits_user_at_idx").on(t.userId, t.at),
    index("app_error_hits_at_idx").on(t.at),
  ],
);

export type AppErrorHitRow = typeof appErrorHits.$inferSelect;
export type NewAppErrorHitRow = typeof appErrorHits.$inferInsert;

/** Agent run metadata: no prompt or reply text is ever stored here. */
export const agentRuns = sqliteTable(
  "agent_runs",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    userId: text("user_id").notNull(),
    provider: text("provider").notNull(),
    model: text("model"),
    status: text("status").notNull().default("ok"),
    errorCode: text("error_code"),
    latencyMs: integer("latency_ms"),
    toolNamesJson: text("tool_names_json").notNull().default("[]"),
    tokensIn: integer("tokens_in").notNull().default(0),
    tokensOut: integer("tokens_out").notNull().default(0),
    autoApplied: integer("auto_applied", { mode: "boolean" }).notNull().default(false),
    autoAppliedCount: integer("auto_applied_count").notNull().default(0),
    proposalsCreated: integer("proposals_created").notNull().default(0),
    proposalsConfirmed: integer("proposals_confirmed").notNull().default(0),
    proposalsRejected: integer("proposals_rejected").notNull().default(0),
    proposalsUndone: integer("proposals_undone").notNull().default(0),
    toolFailuresJson: text("tool_failures_json").notNull().default("[]"),
    guardHitsJson: text("guard_hits_json").notNull().default("[]"),
    dailyCap: integer("daily_cap"),
    callsToday: integer("calls_today"),
    createdAt: createdAt(),
  },
  (t) => [
    index("agent_runs_user_created_idx").on(t.userId, t.createdAt),
    index("agent_runs_created_idx").on(t.createdAt),
    index("agent_runs_status_created_idx").on(t.status, t.createdAt),
  ],
);

export type AgentRunRow = typeof agentRuns.$inferSelect;
export type NewAgentRunRow = typeof agentRuns.$inferInsert;

export const SYSTEM_JOB_RUN_STATUSES = ["running", "success", "error", "skipped"] as const;
export type SystemJobRunStatus = (typeof SYSTEM_JOB_RUN_STATUSES)[number];

/** System-level job run history (separate from per-user job_runs). */
export const jobRunsSystem = sqliteTable(
  "job_runs_system",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    jobName: text("job_name").notNull(),
    userId: text("user_id"),
    startedAt: integer("started_at", { mode: "timestamp_ms" })
      .notNull()
      .default(sql`(unixepoch() * 1000)`),
    finishedAt: integer("finished_at", { mode: "timestamp_ms" }),
    status: text("status", { enum: SYSTEM_JOB_RUN_STATUSES }).notNull().default("running"),
    messageRedacted: text("message_redacted").notNull().default(""),
  },
  (t) => [
    index("job_runs_system_job_started_idx").on(t.jobName, t.startedAt),
    index("job_runs_system_started_idx").on(t.startedAt),
    index("job_runs_system_user_idx").on(t.userId),
  ],
);

export type JobRunSystemRow = typeof jobRunsSystem.$inferSelect;
export type NewJobRunSystemRow = typeof jobRunsSystem.$inferInsert;

/** Landing-page waitlist emails (system-wide, lowercased). Admin later adds them to the allowlist. */
export const waitlist = sqliteTable(
  "waitlist",
  {
    id: text("id")
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    email: text("email").notNull(),
    createdAt: createdAt(),
    source: text("source").notNull().default("landing"),
  },
  (t) => [
    uniqueIndex("waitlist_email_unique").on(t.email),
    index("waitlist_created_idx").on(t.createdAt),
  ],
);

export type WaitlistRow = typeof waitlist.$inferSelect;
export type NewWaitlistRow = typeof waitlist.$inferInsert;
