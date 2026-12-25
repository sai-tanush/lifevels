import { AUTH_MESSAGES } from "@/lib/auth/messages";
import { isAdminDemoEmail, isAdminDemoUserId } from "@/lib/admin-demo";
import { passwordPolicyError } from "@/lib/auth/password-policy";
import {
  PASSWORD_RESET_TTL_MS,
  VERIFY_EMAIL_TTL_MS,
  consumeAuthToken,
  invalidateUserTokens,
  issueAuthToken,
  peekAuthToken,
} from "@/server/system/auth-tokens";
import {
  hasPasswordCredential,
  runDummyPasswordCheck,
  setPasswordCredential,
  verifyUserPassword,
} from "@/server/system/credentials";
import type { User } from "@/server/system/schema";
import {
  bumpSessionVersion,
  cancelScheduledDeletionOnSignIn,
  createUserAccount,
  isDeletionDue,
  findUserByEmail,
  findUserById,
  isValidUserEmail,
  markUserEmailVerified,
  normalizeUserEmail,
  resolveNewAccountPolicy,
} from "@/server/system/users";
import {
  AUTH_RATE_LIMITS,
  peekAuthAttempt,
  reserveAuthAttempt,
} from "@/server/system/auth-attempts";
import { displayNameFor, formatAuthTimestamp, queueAuthEmail, trimAppUrl } from "./email-notify";

export type FlowResult = { ok: true } | { ok: false; error: string };

export type ResetPasswordResult = { ok: true; userId: string } | { ok: false; error: string };

export type LoginFailureReason = "wrong_password" | "unverified" | "disabled" | "deletion_due";

export type LoginFlowResult =
  | { ok: true; user: User; deletionCancelled?: true }
  | { ok: false; error: string; unverified?: boolean; reason: LoginFailureReason };

export type PasswordUpdateResult =
  { ok: true; sessionVersion: number } | { ok: false; error: string };

export async function signUpWithPassword({
  name,
  email: rawEmail,
  password,
  appUrl,
  now = new Date(),
}: {
  name?: string | null;
  email: string;
  password: string;
  appUrl: string;
  now?: Date;
}): Promise<FlowResult> {
  const email = normalizeUserEmail(rawEmail ?? "");
  if (!email || !isValidUserEmail(email)) {
    return { ok: false, error: AUTH_MESSAGES.emailInvalid };
  }
  const policyError = passwordPolicyError(password ?? "", email);
  if (policyError) return { ok: false, error: policyError };
  if (isAdminDemoEmail(email)) {
    await runDummyPasswordCheck(password);
    return { ok: true };
  }

  // No enumeration: existing accounts and refused sign-ups look identical,
  // including the cost of a bcrypt compare when we return early.
  if (findUserByEmail(email)) {
    await runDummyPasswordCheck(password);
    return { ok: true };
  }

  const policy = resolveNewAccountPolicy(email);
  if (!policy.ok || policy.isOwner) {
    // The owner account is never created by email sign-up (the owner uses
    // Google or APP_PASSWORD, then sets a password in Settings).
    await runDummyPasswordCheck(password);
    return { ok: true };
  }

  const cleanName = name?.trim().slice(0, 120) || null;
  const created = createUserAccount({
    email,
    name: cleanName,
    emailVerifiedAt: null,
    lastLoginAt: null,
  });
  if (!created.ok) {
    await runDummyPasswordCheck(password);
    return { ok: true };
  }

  const user = created.user;
  await setPasswordCredential(user.id, password);

  const base = trimAppUrl(appUrl);
  const issued = issueAuthToken({
    userId: user.id,
    type: "verify_email",
    now,
    ttlMs: VERIFY_EMAIL_TTL_MS,
  });
  const verifyUrl = `${base}/verify-email?token=${encodeURIComponent(issued.token)}`;
  await queueAuthEmail({
    to: user.email,
    template: "verify_email",
    variables: {
      name: displayNameFor(user),
      verifyUrl,
      expiresInHours: Math.round(VERIFY_EMAIL_TTL_MS / (60 * 60 * 1000)),
      appUrl: base,
    },
    userId: user.id,
  });
  return { ok: true };
}

export async function resendVerification({
  email: rawEmail,
  appUrl,
  now = new Date(),
}: {
  email: string;
  appUrl: string;
  now?: Date;
}): Promise<FlowResult> {
  const email = normalizeUserEmail(rawEmail ?? "");
  if (!email || !isValidUserEmail(email)) return { ok: true };
  const user = findUserByEmail(email);
  if (
    !user ||
    user.status !== "active" ||
    user.emailVerifiedAt ||
    isAdminDemoUserId(user.id) ||
    isAdminDemoEmail(user.email)
  ) {
    return { ok: true };
  }

  const base = trimAppUrl(appUrl);
  const issued = issueAuthToken({
    userId: user.id,
    type: "verify_email",
    now,
    ttlMs: VERIFY_EMAIL_TTL_MS,
  });
  await queueAuthEmail({
    to: user.email,
    template: "verify_email",
    variables: {
      name: displayNameFor(user),
      verifyUrl: `${base}/verify-email?token=${encodeURIComponent(issued.token)}`,
      expiresInHours: Math.round(VERIFY_EMAIL_TTL_MS / (60 * 60 * 1000)),
      appUrl: base,
    },
    userId: user.id,
  });
  return { ok: true };
}

export async function verifyEmailWithToken({
  token,
  appUrl,
  now = new Date(),
}: {
  token: string;
  appUrl: string;
  now?: Date;
}): Promise<FlowResult> {
  const consumed = consumeAuthToken(token, "verify_email", now);
  if (!consumed.ok) return { ok: false, error: AUTH_MESSAGES.linkInvalid };
  const user = findUserById(consumed.userId);
  if (!user || user.status !== "active" || isAdminDemoUserId(user.id)) {
    return { ok: false, error: AUTH_MESSAGES.linkInvalid };
  }
  const newlyVerified = markUserEmailVerified(user.id, now);
  if (newlyVerified) {
    const base = trimAppUrl(appUrl);
    await queueAuthEmail({
      to: user.email,
      template: "welcome",
      variables: { name: displayNameFor(user), appUrl: base },
      userId: user.id,
    });
  }
  return { ok: true };
}

export async function requestPasswordReset({
  email: rawEmail,
  appUrl,
  now = new Date(),
}: {
  email: string;
  appUrl: string;
  now?: Date;
}): Promise<FlowResult> {
  const email = normalizeUserEmail(rawEmail ?? "");
  if (!email || !isValidUserEmail(email)) return { ok: true };
  const user = findUserByEmail(email);
  if (
    !user ||
    user.status !== "active" ||
    !user.emailVerifiedAt ||
    isAdminDemoUserId(user.id) ||
    isAdminDemoEmail(user.email)
  ) {
    return { ok: true };
  }

  const base = trimAppUrl(appUrl);
  const issued = issueAuthToken({
    userId: user.id,
    type: "password_reset",
    now,
    ttlMs: PASSWORD_RESET_TTL_MS,
  });
  await queueAuthEmail({
    to: user.email,
    template: "password_reset",
    variables: {
      name: displayNameFor(user),
      resetUrl: `${base}/reset-password?token=${encodeURIComponent(issued.token)}`,
      expiresInMinutes: Math.round(PASSWORD_RESET_TTL_MS / (60 * 1000)),
      appUrl: base,
    },
    userId: user.id,
  });
  return { ok: true };
}

export async function resetPasswordWithToken({
  token,
  password,
  confirmPassword,
  appUrl,
  now = new Date(),
}: {
  token: string;
  password: string;
  confirmPassword?: string;
  appUrl: string;
  now?: Date;
}): Promise<ResetPasswordResult> {
  if (confirmPassword !== undefined && password !== confirmPassword) {
    return { ok: false, error: AUTH_MESSAGES.passwordMismatch };
  }
  const peeked = peekAuthToken(token, "password_reset", now);
  if (!peeked.ok) return { ok: false, error: AUTH_MESSAGES.linkInvalid };
  const user = findUserById(peeked.userId);
  if (!user || user.status !== "active" || isAdminDemoUserId(user.id)) {
    return { ok: false, error: AUTH_MESSAGES.linkInvalid };
  }
  const policyError = passwordPolicyError(password ?? "", user.email);
  if (policyError) return { ok: false, error: policyError };

  const consumed = consumeAuthToken(token, "password_reset", now);
  if (!consumed.ok) return { ok: false, error: AUTH_MESSAGES.linkInvalid };

  await setPasswordCredential(user.id, password);
  markUserEmailVerified(user.id, now);
  invalidateUserTokens(user.id, undefined, now);
  bumpSessionVersion(user.id);

  const base = trimAppUrl(appUrl);
  await queueAuthEmail({
    to: user.email,
    template: "password_changed",
    variables: {
      name: displayNameFor(user),
      changedAt: formatAuthTimestamp(now),
      appUrl: base,
    },
    userId: user.id,
  });
  return { ok: true, userId: user.id };
}

export async function authenticateWithPassword({
  email: rawEmail,
  password,
  now = new Date(),
}: {
  email: string;
  password: string;
  now?: Date;
}): Promise<LoginFlowResult> {
  const email = normalizeUserEmail(rawEmail ?? "");
  if (!email || !isValidUserEmail(email) || typeof password !== "string" || !password) {
    await runDummyPasswordCheck(password ?? "");
    return { ok: false, error: AUTH_MESSAGES.invalidCredentials, reason: "wrong_password" };
  }
  const user = findUserByEmail(email);
  if (user && user.status === "disabled" && !isAdminDemoUserId(user.id)) {
    const matches = await verifyUserPassword(user.id, password);
    if (matches) {
      return { ok: false, error: AUTH_MESSAGES.accountDisabled, reason: "disabled" };
    }
    return { ok: false, error: AUTH_MESSAGES.invalidCredentials, reason: "disabled" };
  }
  if (!user || user.status !== "active" || isAdminDemoUserId(user.id)) {
    await runDummyPasswordCheck(password);
    return { ok: false, error: AUTH_MESSAGES.invalidCredentials, reason: "wrong_password" };
  }
  const matches = await verifyUserPassword(user.id, password);
  if (!matches) {
    return { ok: false, error: AUTH_MESSAGES.invalidCredentials, reason: "wrong_password" };
  }
  if (!user.emailVerifiedAt) {
    return {
      ok: false,
      error: AUTH_MESSAGES.unverifiedEmail,
      unverified: true,
      reason: "unverified",
    };
  }
  if (isDeletionDue(user, now)) {
    return { ok: false, error: AUTH_MESSAGES.accountDeletionDue, reason: "deletion_due" };
  }
  const cancellation = cancelScheduledDeletionOnSignIn(user, now);
  return cancellation.cancelled
    ? { ok: true, user: cancellation.user, deletionCancelled: true }
    : { ok: true, user: cancellation.user };
}

export async function changePasswordWithCurrent({
  userId,
  currentPassword,
  newPassword,
  confirmPassword,
  appUrl,
  now = new Date(),
}: {
  userId: string;
  currentPassword: string;
  newPassword: string;
  confirmPassword?: string;
  appUrl: string;
  now?: Date;
}): Promise<PasswordUpdateResult> {
  const user = findUserById(userId);
  if (!user || user.status !== "active") {
    return { ok: false, error: "Your session ended. Sign in again." };
  }
  if (!hasPasswordCredential(user.id)) {
    return { ok: false, error: "This account doesn't have a password yet." };
  }
  const currentMatches = await verifyUserPassword(user.id, currentPassword ?? "");
  if (!currentMatches) return { ok: false, error: AUTH_MESSAGES.currentPasswordWrong };
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    return { ok: false, error: AUTH_MESSAGES.passwordMismatch };
  }
  const policyError = passwordPolicyError(newPassword ?? "", user.email);
  if (policyError) return { ok: false, error: policyError };

  await setPasswordCredential(user.id, newPassword);
  const sessionVersion = bumpSessionVersion(user.id);
  if (sessionVersion === null) return { ok: false, error: "Your session ended. Sign in again." };

  const base = trimAppUrl(appUrl);
  await queueAuthEmail({
    to: user.email,
    template: "password_changed",
    variables: {
      name: displayNameFor(user),
      changedAt: formatAuthTimestamp(now),
      appUrl: base,
    },
    userId: user.id,
  });
  return { ok: true, sessionVersion };
}

export async function setPasswordWithoutCurrent({
  userId,
  newPassword,
  confirmPassword,
  appUrl,
  now = new Date(),
}: {
  userId: string;
  newPassword: string;
  confirmPassword?: string;
  appUrl: string;
  now?: Date;
}): Promise<PasswordUpdateResult> {
  const user = findUserById(userId);
  if (!user || user.status !== "active" || isAdminDemoUserId(user.id)) {
    return { ok: false, error: "Your session ended. Sign in again." };
  }
  if (hasPasswordCredential(user.id)) {
    return { ok: false, error: "Enter your current password to change it." };
  }
  if (confirmPassword !== undefined && newPassword !== confirmPassword) {
    return { ok: false, error: AUTH_MESSAGES.passwordMismatch };
  }
  const policyError = passwordPolicyError(newPassword ?? "", user.email);
  if (policyError) return { ok: false, error: policyError };

  await setPasswordCredential(user.id, newPassword);
  const sessionVersion = bumpSessionVersion(user.id);
  if (sessionVersion === null) return { ok: false, error: "Your session ended. Sign in again." };

  const base = trimAppUrl(appUrl);
  await queueAuthEmail({
    to: user.email,
    template: "password_changed",
    variables: {
      name: displayNameFor(user),
      changedAt: formatAuthTimestamp(now),
      appUrl: base,
    },
    userId: user.id,
  });
  return { ok: true, sessionVersion };
}

export type DeleteConfirmationResult = { ok: true } | { ok: false; error: string };

export async function verifyDeleteAccountConfirmation({
  userId,
  email,
  typedEmail,
  password,
  typedDelete,
  now = new Date(),
}: {
  userId: string;
  email: string;
  typedEmail: string;
  password?: string;
  typedDelete?: string;
  now?: Date;
}): Promise<DeleteConfirmationResult> {
  const typed = (typedEmail ?? "").trim().toLowerCase();
  if (!typed) return { ok: false, error: "Type your email to confirm." };
  if (typed !== email.trim().toLowerCase()) {
    return { ok: false, error: "That email doesn't match your account." };
  }

  if (hasPasswordCredential(userId)) {
    const limitKey = `delete-account:user:${userId}`;
    const currentLimit = peekAuthAttempt(
      limitKey,
      AUTH_RATE_LIMITS.deleteAccount.limit,
      AUTH_RATE_LIMITS.deleteAccount.windowMs,
      now,
    );
    if (!currentLimit.allowed) return { ok: false, error: AUTH_MESSAGES.rateLimited };
    const reservation = reserveAuthAttempt(
      limitKey,
      AUTH_RATE_LIMITS.deleteAccount.limit,
      AUTH_RATE_LIMITS.deleteAccount.windowMs,
      now,
    );
    if (!reservation.allowed) return { ok: false, error: AUTH_MESSAGES.rateLimited };
    let matches = false;
    try {
      matches = await verifyUserPassword(userId, password ?? "");
    } catch (error) {
      reservation.release();
      throw error;
    }
    if (!matches) return { ok: false, error: AUTH_MESSAGES.currentPasswordWrong };
    reservation.release();
    return { ok: true };
  }

  if ((typedDelete ?? "").trim().toUpperCase() !== "DELETE") {
    return { ok: false, error: "Type DELETE to confirm." };
  }
  return { ok: true };
}
