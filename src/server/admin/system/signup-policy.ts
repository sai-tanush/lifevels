import { eq } from "drizzle-orm";
import {
  parseAllowedEmails,
  resolveSignupMode,
  type SignupMode,
} from "@/lib/auth/google-signin";
import { systemDb } from "@/server/system/client";
import { systemSettings } from "@/server/system/schema";

export const SIGNUP_POLICY_KEY = "admin.signup_policy";
export type { SignupMode };
export const MAX_ALLOWLIST_SIZE = 500;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SignupPolicyOverride = {
  mode?: SignupMode;
  /** null explicitly removes an environment cap. */
  maxUsers?: number | null;
  allowedEmails?: string[];
};

export type EffectiveSignupPolicy = {
  mode: SignupMode;
  maxUsers: number | null;
  allowedEmails: string[];
  source: "admin" | "env";
  overridden: {
    mode: boolean;
    maxUsers: boolean;
    allowedEmails: boolean;
  };
};

export type SignupPolicyView = EffectiveSignupPolicy & {
  overridePresent: boolean;
  envDefaults: {
    mode: SignupMode;
    maxUsers: number | null;
    allowedEmails: string[];
  };
};

export function normalizeSignupEmail(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().toLowerCase() : "";
}

export function isValidSignupEmail(raw: unknown): boolean {
  const email = normalizeSignupEmail(raw);
  return email.length > 0 && email.length <= 254 && EMAIL_PATTERN.test(email);
}

export function normalizeAllowedEmails(values: unknown[]): string[] {
  const set = new Set<string>();
  for (const value of values) {
    if (!isValidSignupEmail(value)) continue;
    set.add(normalizeSignupEmail(value));
    if (set.size >= MAX_ALLOWLIST_SIZE) break;
  }
  return Array.from(set).sort();
}

function parseEnvMaxUsers(raw: string | undefined): number | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 0) return null;
  return parsed;
}

function parseOverrideMaxUsers(value: unknown): number | null | undefined {
  if (value === null) return null;
  if (typeof value === "number" && Number.isSafeInteger(value) && value >= 0) return value;
  return undefined;
}

/** Reads the admin override from system_settings; invalid/empty values fall back to env. */
export function readSignupPolicyOverride(): SignupPolicyOverride | null {
  try {
    const row = systemDb
      .select({ value: systemSettings.value })
      .from(systemSettings)
      .where(eq(systemSettings.key, SIGNUP_POLICY_KEY))
      .get();
    if (!row) return null;
    const parsed: unknown = JSON.parse(row.value);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    const source = parsed as Record<string, unknown>;
    const override: SignupPolicyOverride = {};
    if (source.mode === "open" || source.mode === "allowlist") {
      override.mode = source.mode;
    }
    if ("maxUsers" in source) {
      const maxUsers = parseOverrideMaxUsers(source.maxUsers);
      if (maxUsers !== undefined) override.maxUsers = maxUsers;
    }
    if (Array.isArray(source.allowedEmails)) {
      override.allowedEmails = normalizeAllowedEmails(source.allowedEmails);
    }
    return Object.keys(override).length > 0 ? override : null;
  } catch {
    return null;
  }
}

export function writeSignupPolicyOverride(
  override: SignupPolicyOverride | null,
  now: Date = new Date(),
): void {
  if (!override) {
    systemDb.delete(systemSettings).where(eq(systemSettings.key, SIGNUP_POLICY_KEY)).run();
    return;
  }
  const payload: SignupPolicyOverride = {};
  if (override.mode === "open" || override.mode === "allowlist") payload.mode = override.mode;
  if (override.maxUsers !== undefined) payload.maxUsers = override.maxUsers;
  if (override.allowedEmails !== undefined) {
    payload.allowedEmails = normalizeAllowedEmails(override.allowedEmails);
  }
  if (Object.keys(payload).length === 0) {
    systemDb.delete(systemSettings).where(eq(systemSettings.key, SIGNUP_POLICY_KEY)).run();
    return;
  }
  systemDb
    .insert(systemSettings)
    .values({ key: SIGNUP_POLICY_KEY, value: JSON.stringify(payload), updatedAt: now })
    .onConflictDoUpdate({
      target: systemSettings.key,
      set: { value: JSON.stringify(payload), updatedAt: now },
    })
    .run();
}

function envDefaults(env: Record<string, string | undefined>) {
  return {
    mode: resolveSignupMode(env.SIGNUP_MODE),
    maxUsers: parseEnvMaxUsers(env.MAX_USERS),
    allowedEmails: [...parseAllowedEmails(env.ALLOWED_EMAILS)],
  };
}

function effectiveFrom(
  env: Record<string, string | undefined>,
  override: SignupPolicyOverride | null,
): EffectiveSignupPolicy {
  const defaults = envDefaults(env);
  if (!override) {
    return {
      mode: defaults.mode,
      maxUsers: defaults.maxUsers,
      allowedEmails: defaults.allowedEmails,
      source: "env",
      overridden: { mode: false, maxUsers: false, allowedEmails: false },
    };
  }
  return {
    mode: override.mode ?? defaults.mode,
    maxUsers: override.maxUsers !== undefined ? override.maxUsers : defaults.maxUsers,
    allowedEmails: override.allowedEmails ?? defaults.allowedEmails,
    source: "admin",
    overridden: {
      mode: override.mode !== undefined,
      maxUsers: override.maxUsers !== undefined,
      allowedEmails: override.allowedEmails !== undefined,
    },
  };
}

/** Effective sign-up policy: admin DB setting when set, environment otherwise. */
export function getEffectiveSignupPolicy(
  env: Record<string, string | undefined> = process.env,
): EffectiveSignupPolicy {
  return effectiveFrom(env, readSignupPolicyOverride());
}

export function getSignupPolicyView(
  env: Record<string, string | undefined> = process.env,
): SignupPolicyView {
  const override = readSignupPolicyOverride();
  return {
    ...effectiveFrom(env, override),
    overridePresent: override !== null,
    envDefaults: envDefaults(env),
  };
}

export type SignupPolicyResult =
  | { ok: true; policy: EffectiveSignupPolicy }
  | { ok: false; error: string };

export function saveSignupPolicy(input: {
  mode: SignupMode;
  maxUsers: number | null;
}): SignupPolicyResult {
  if (input.mode !== "open" && input.mode !== "allowlist") {
    return { ok: false, error: "Choose allowlist or open sign-up." };
  }
  if (
    input.maxUsers !== null &&
    (!Number.isSafeInteger(input.maxUsers) || input.maxUsers < 1)
  ) {
    return { ok: false, error: "MAX_USERS must be a whole number of 1 or more." };
  }
  const current = readSignupPolicyOverride() ?? {};
  writeSignupPolicyOverride({ ...current, mode: input.mode, maxUsers: input.maxUsers });
  return { ok: true, policy: getEffectiveSignupPolicy() };
}

export type AllowlistMutationResult =
  | { ok: true; changed: boolean; policy: EffectiveSignupPolicy }
  | { ok: false; error: string };

/** Adds one valid email to the DB-backed allowlist (merging any env defaults once). */
export function addAllowlistEmail(rawEmail: unknown): AllowlistMutationResult {
  const email = normalizeSignupEmail(rawEmail);
  if (!isValidSignupEmail(email)) return { ok: false, error: "Enter a valid email address." };
  const effective = getEffectiveSignupPolicy();
  const current = readSignupPolicyOverride() ?? {};
  const list = effective.allowedEmails;
  const already = list.includes(email);
  if (already) return { ok: true, changed: false, policy: effective };
  if (list.length >= MAX_ALLOWLIST_SIZE) {
    return { ok: false, error: "The allowlist is full." };
  }
  writeSignupPolicyOverride({ ...current, allowedEmails: [...list, email] });
  return { ok: true, changed: true, policy: getEffectiveSignupPolicy() };
}

/** Removes one email from the effective allowlist (creating an override if env had it). */
export function removeAllowlistEmail(rawEmail: unknown): AllowlistMutationResult {
  const email = normalizeSignupEmail(rawEmail);
  if (!isValidSignupEmail(email)) return { ok: false, error: "Enter a valid email address." };
  const effective = getEffectiveSignupPolicy();
  const current = readSignupPolicyOverride() ?? {};
  if (!effective.allowedEmails.includes(email)) {
    return { ok: true, changed: false, policy: effective };
  }
  const next = effective.allowedEmails.filter((item) => item !== email);
  writeSignupPolicyOverride({ ...current, allowedEmails: next });
  return { ok: true, changed: true, policy: getEffectiveSignupPolicy() };
}

/** Drops every DB override so environment values apply again. */
export function resetSignupPolicy(): EffectiveSignupPolicy {
  writeSignupPolicyOverride(null);
  return getEffectiveSignupPolicy();
}
