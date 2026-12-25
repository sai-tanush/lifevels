import { and, count, eq } from "drizzle-orm";
import { AGENT_DAILY_CAP_MAX } from "@/lib/agent-models";
import { maskEmail } from "@/server/email/mask";
import { isEmailConfigured } from "@/server/email";
import { recordAdminAudit } from "@/server/admin/audit";
import { requireRecentAuth } from "@/server/admin/recent-auth";
import { displayNameFor, formatAuthTimestamp, queueAuthEmail } from "@/server/auth/email-notify";
import { listApiTokens, revokeApiToken } from "@/server/system/api-tokens";
import { issueAuthToken } from "@/server/system/auth-tokens";
import { systemDb } from "@/server/system/client";
import { hasPasswordCredential } from "@/server/system/credentials";
import {
  systemSettings,
  users,
  type User,
} from "@/server/system/schema";
import {
  bumpSessionVersion,
  cancelUserDeletionSchedule,
  deleteUserAccount,
  findUserById,
} from "@/server/system/users";
import { clearUserCache } from "@/server/system/user-cache";
import { userAgentAutoApplyOffKey, userAgentDailyCapKey } from "./keys";

export type UserMutationResult = { ok: true } | { ok: false; error: string };

type AuditInput = {
  actorId: string;
  action: string;
  targetId: string;
  detail?: Record<string, unknown>;
  ip?: string | null;
};

function writeAudit(input: AuditInput): void {
  recordAdminAudit({
    actorId: input.actorId,
    action: input.action,
    targetType: "user",
    targetId: input.targetId,
    detail: input.detail ?? {},
    ip: input.ip ?? null,
  });
}

function checkActor(actorId: string): { ok: true; actor: User } | { ok: false; error: string } {
  const actor = findUserById(actorId);
  if (!actor || actor.status !== "active" || actor.role !== "owner") {
    return { ok: false, error: "Not found." };
  }
  return { ok: true, actor };
}

function resolveTarget(
  actorId: string,
  targetId: string,
): { ok: true; target: User } | { ok: false; error: string } {
  if (!targetId || !targetId.trim()) return { ok: false, error: "Choose a user." };
  const target = findUserById(targetId.trim());
  if (!target) return { ok: false, error: "That user no longer exists." };
  if (target.id === actorId) return { ok: false, error: "You can't change your own account here." };
  return { ok: true, target };
}

function appBaseUrl(appUrl?: string | null): string {
  const raw = appUrl?.trim() || process.env.APP_URL?.trim() || "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

function activeOwnerCount(): number {
  return (
    systemDb
      .select({ value: count() })
      .from(users)
      .where(and(eq(users.role, "owner"), eq(users.status, "active")))
      .get()?.value ?? 0
  );
}

export type SetUserStatusInput = {
  actorId: string;
  targetId: string;
  status: "active" | "disabled";
  ip?: string | null;
};

/** Disables or re-enables an account. Disabling also ends every open session. */
export function setUserStatus(input: SetUserStatusInput): UserMutationResult {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;

  if (input.status !== "active" && input.status !== "disabled") {
    return { ok: false, error: "Choose active or disabled." };
  }

  if (input.status === "disabled") {
    if (target.status === "disabled") {
      return { ok: false, error: "This account is already disabled." };
    }
    if (target.role === "owner" && activeOwnerCount() <= 1) {
      return { ok: false, error: "You can't disable the last active owner." };
    }
    systemDb.update(users).set({ status: "disabled" }).where(eq(users.id, target.id)).run();
    bumpSessionVersion(target.id);
    clearUserCache(target.id);
    writeAudit({
      actorId: input.actorId,
      action: "user.disable",
      targetId: target.id,
      detail: { maskedEmail: maskEmail(target.email) },
      ip: input.ip,
    });
    return { ok: true };
  }

  if (target.status === "active") {
    return { ok: false, error: "This account is already active." };
  }
  systemDb.update(users).set({ status: "active" }).where(eq(users.id, target.id)).run();
  clearUserCache(target.id);
  writeAudit({
    actorId: input.actorId,
    action: "user.enable",
    targetId: target.id,
    detail: { maskedEmail: maskEmail(target.email) },
    ip: input.ip,
  });
  return { ok: true };
}

export type SignOutEverywhereInput = {
  actorId: string;
  targetId: string;
  ip?: string | null;
};

/** Bumps the target's session version so every device is signed out. */
export function signOutUserEverywhere(input: SignOutEverywhereInput): UserMutationResult {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  const nextVersion = bumpSessionVersion(target.id);
  if (nextVersion === null) return { ok: false, error: "That user no longer exists." };
  clearUserCache(target.id);
  writeAudit({
    actorId: input.actorId,
    action: "user.sign_out_everywhere",
    targetId: target.id,
    detail: { sessionVersion: nextVersion },
    ip: input.ip,
  });
  return { ok: true };
}

export type ResendVerificationInput = {
  actorId: string;
  targetId: string;
  appUrl?: string | null;
  ip?: string | null;
};

/** Sends a fresh 24-hour verification link to an unverified active user. */
export async function resendUserVerificationEmail(
  input: ResendVerificationInput,
): Promise<UserMutationResult> {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  if (target.emailVerifiedAt) {
    return { ok: false, error: "This user's email is already verified." };
  }
  if (target.status !== "active") {
    return { ok: false, error: "Enable the account before sending a verification email." };
  }
  if (!isEmailConfigured()) {
    return { ok: false, error: "Email sending isn't set up on this server." };
  }
  const base = appBaseUrl(input.appUrl);
  const issued = issueAuthToken({ userId: target.id, type: "verify_email" });
  const queued = await queueAuthEmail({
    to: target.email,
    template: "verify_email",
    variables: {
      name: displayNameFor(target),
      verifyUrl: `${base}/verify-email?token=${encodeURIComponent(issued.token)}`,
      expiresInHours: 24,
      appUrl: base,
    },
    userId: target.id,
  });
  if (!queued) return { ok: false, error: "Couldn't queue the verification email. Try again." };
  writeAudit({
    actorId: input.actorId,
    action: "user.resend_verification",
    targetId: target.id,
    detail: { maskedEmail: maskEmail(target.email) },
    ip: input.ip,
  });
  return { ok: true };
}

export type SendPasswordResetInput = {
  actorId: string;
  targetId: string;
  appUrl?: string | null;
  ip?: string | null;
};

/** Sends a fresh 60-minute password reset link to a user who has a password. */
export async function sendUserPasswordResetEmail(
  input: SendPasswordResetInput,
): Promise<UserMutationResult> {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  if (!hasPasswordCredential(target.id)) {
    return { ok: false, error: "This user signs in with Google and has no password." };
  }
  if (target.status !== "active") {
    return { ok: false, error: "Enable the account before sending a password reset email." };
  }
  if (!isEmailConfigured()) {
    return { ok: false, error: "Email sending isn't set up on this server." };
  }
  const base = appBaseUrl(input.appUrl);
  const issued = issueAuthToken({ userId: target.id, type: "password_reset" });
  const queued = await queueAuthEmail({
    to: target.email,
    template: "password_reset",
    variables: {
      name: displayNameFor(target),
      resetUrl: `${base}/reset-password?token=${encodeURIComponent(issued.token)}`,
      expiresInMinutes: 60,
      appUrl: base,
    },
    userId: target.id,
  });
  if (!queued) return { ok: false, error: "Couldn't queue the password reset email. Try again." };
  writeAudit({
    actorId: input.actorId,
    action: "user.send_password_reset",
    targetId: target.id,
    detail: { maskedEmail: maskEmail(target.email) },
    ip: input.ip,
  });
  return { ok: true };
}

export type RevokeUserTokenInput = {
  actorId: string;
  targetId: string;
  tokenId: string;
  ip?: string | null;
};

/** Revokes one API token by id; only its prefix is written to the audit log. */
export function revokeUserApiToken(input: RevokeUserTokenInput): UserMutationResult {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  const token = listApiTokens(target.id).find((row) => row.id === input.tokenId);
  if (!token) return { ok: false, error: "That token no longer exists." };
  if (token.revokedAt) return { ok: false, error: "That token is already revoked." };
  const revoked = revokeApiToken(target.id, token.id);
  if (!revoked) return { ok: false, error: "That token is already revoked." };
  writeAudit({
    actorId: input.actorId,
    action: "user.revoke_api_token",
    targetId: target.id,
    detail: { prefix: token.prefix },
    ip: input.ip,
  });
  return { ok: true };
}

export type RevokeAllUserTokensInput = {
  actorId: string;
  targetId: string;
  ip?: string | null;
};

/** Revokes every not-yet-revoked API token belonging to the target user. */
export function revokeAllUserApiTokens(input: RevokeAllUserTokensInput): UserMutationResult {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  const tokens = listApiTokens(target.id).filter((row) => !row.revokedAt);
  if (tokens.length === 0) return { ok: false, error: "This user has no API tokens to revoke." };
  let revoked = 0;
  for (const token of tokens) {
    if (revokeApiToken(target.id, token.id)) revoked += 1;
  }
  if (revoked === 0) return { ok: false, error: "This user has no API tokens to revoke." };
  writeAudit({
    actorId: input.actorId,
    action: "user.revoke_all_api_tokens",
    targetId: target.id,
    detail: { count: revoked },
    ip: input.ip,
  });
  return { ok: true };
}

export type SetAgentAutoApplyOffInput = {
  actorId: string;
  targetId: string;
  off: boolean;
  ip?: string | null;
};

/** Writes or clears the system_settings override that forces agent auto-apply off. */
export function setUserAgentAutoApplyOff(input: SetAgentAutoApplyOffInput): UserMutationResult {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  if (typeof input.off !== "boolean") return { ok: false, error: "Choose on or off." };
  const target = targetCheck.target;
  const key = userAgentAutoApplyOffKey(target.id);
  if (input.off) {
    systemDb
      .insert(systemSettings)
      .values({ key, value: "true", updatedAt: new Date() })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value: "true", updatedAt: new Date() } })
      .run();
  } else {
    systemDb.delete(systemSettings).where(eq(systemSettings.key, key)).run();
  }
  writeAudit({
    actorId: input.actorId,
    action: "user.agent_auto_apply",
    targetId: target.id,
    detail: { off: input.off },
    ip: input.ip,
  });
  return { ok: true };
}

export type SetAgentDailyCapInput = {
  actorId: string;
  targetId: string;
  dailyCap: number | null;
  ip?: string | null;
};

/** Sets or clears the per-user agent daily call cap override. */
export function setUserAgentDailyCap(input: SetAgentDailyCapInput): UserMutationResult {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  const key = userAgentDailyCapKey(target.id);
  if (input.dailyCap === null) {
    systemDb.delete(systemSettings).where(eq(systemSettings.key, key)).run();
  } else {
    if (
      typeof input.dailyCap !== "number" ||
      !Number.isInteger(input.dailyCap) ||
      input.dailyCap < 1 ||
      input.dailyCap > AGENT_DAILY_CAP_MAX
    ) {
      return { ok: false, error: `Set a daily cap between 1 and ${AGENT_DAILY_CAP_MAX}.` };
    }
    systemDb
      .insert(systemSettings)
      .values({ key, value: String(input.dailyCap), updatedAt: new Date() })
      .onConflictDoUpdate({
        target: systemSettings.key,
        set: { value: String(input.dailyCap), updatedAt: new Date() },
      })
      .run();
  }
  writeAudit({
    actorId: input.actorId,
    action: "user.agent_daily_cap",
    targetId: target.id,
    detail: { dailyCap: input.dailyCap },
    ip: input.ip,
  });
  return { ok: true };
}

export type DeleteUserByAdminInput = {
  actorId: string;
  targetId: string;
  confirmEmail: string;
  ip?: string | null;
};

/**
 * Permanently deletes a user after recent-auth and typed email confirmation,
 * using the existing delete path, then queues the account_deleted email and
 * writes an audit row.
 */
export async function deleteUserByAdmin(
  input: DeleteUserByAdminInput,
): Promise<UserMutationResult> {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  if (!(await requireRecentAuth(input.actorId))) {
    return { ok: false, error: "Confirm it's you again to delete this account." };
  }
  const typed = (input.confirmEmail ?? "").trim().toLowerCase();
  if (!typed) return { ok: false, error: "Type the user's email to confirm." };
  if (typed !== target.email.toLowerCase()) {
    return { ok: false, error: "That email doesn't match this user." };
  }
  const deletedAt = formatAuthTimestamp(new Date());
  const result = deleteUserAccount(target.id);
  if (!result.ok) {
    if (result.reason === "owner_has_other_users") {
      return { ok: false, error: "The owner can't be deleted while other accounts exist." };
    }
    return { ok: false, error: "That user no longer exists." };
  }
  await queueAuthEmail({
    to: target.email,
    template: "account_deleted",
    variables: { name: displayNameFor(target), deletedAt },
    userId: target.id,
  });
  writeAudit({
    actorId: input.actorId,
    action: "user.delete",
    targetId: target.id,
    detail: { maskedEmail: maskEmail(target.email) },
    ip: input.ip,
  });
  return { ok: true };
}

export type CancelScheduledDeletionInput = {
  actorId: string;
  targetId: string;
  ip?: string | null;
};

/**
 * Cancels a user's scheduled account deletion after recent-auth, then writes
 * a user.deletion_cancel audit row. Admin cannot schedule deletion; only the
 * account owner can do that from Settings.
 */
export async function cancelScheduledUserDeletion(
  input: CancelScheduledDeletionInput,
): Promise<UserMutationResult> {
  const actorCheck = checkActor(input.actorId);
  if (!actorCheck.ok) return actorCheck;
  const targetCheck = resolveTarget(input.actorId, input.targetId);
  if (!targetCheck.ok) return targetCheck;
  const target = targetCheck.target;
  if (!(await requireRecentAuth(input.actorId))) {
    return { ok: false, error: "Confirm it's you again to cancel this deletion." };
  }
  if (!target.deletionScheduledAt) {
    return { ok: false, error: "This account doesn't have a scheduled deletion." };
  }
  if (!cancelUserDeletionSchedule(target.id)) {
    return { ok: false, error: "This account doesn't have a scheduled deletion." };
  }
  writeAudit({
    actorId: input.actorId,
    action: "user.deletion_cancel",
    targetId: target.id,
    detail: { maskedEmail: maskEmail(target.email) },
    ip: input.ip,
  });
  return { ok: true };
}
