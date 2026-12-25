"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { AGENT_DAILY_CAP_MAX } from "@/lib/agent-models";
import { clientIpFromHeaders, requestOriginFromHeaders } from "@/lib/auth/http";
import { resolveAppUrl } from "@/lib/auth/google-signin";
import { friendlyValidationMessage } from "@/lib/validation-messages";
import { AdminNotFoundError, assertSuperAdminAction } from "@/server/admin/guard";
import {
  cancelScheduledUserDeletion,
  deleteUserByAdmin,
  resendUserVerificationEmail,
  revokeAllUserApiTokens,
  revokeUserApiToken,
  sendUserPasswordResetEmail,
  setUserAgentAutoApplyOff,
  setUserAgentDailyCap,
  setUserStatus,
  signOutUserEverywhere,
  type UserMutationResult,
} from "./mutations";

export type AdminUserActionResult = { ok?: boolean; error?: string };

type AdminRequestContext =
  | { adminId: string; ip: string | null; appUrl: string | null }
  | { error: string };

async function adminRequestContext(): Promise<AdminRequestContext> {
  let adminId: string;
  try {
    const admin = await assertSuperAdminAction();
    adminId = admin.id;
  } catch (error) {
    if (error instanceof AdminNotFoundError) return { error: "Not found." };
    throw error;
  }
  let ip: string | null = null;
  let appUrl: string | null = null;
  try {
    const headerList = await headers();
    ip = clientIpFromHeaders(headerList);
    appUrl = resolveAppUrl(requestOriginFromHeaders(headerList));
  } catch {
    // unit tests call actions outside a Next request scope
  }
  return { adminId, ip, appUrl };
}

function validationError(error: z.ZodError): AdminUserActionResult {
  return { error: friendlyValidationMessage(error, { fallback: "Check the request and try again." }) };
}

function toResult(result: UserMutationResult): AdminUserActionResult {
  return result.ok ? { ok: true } : { error: result.error };
}

const userIdSchema = z.string().trim().min(1, "Choose a user.").max(200);
const userOnlySchema = z.object({ userId: userIdSchema });
const tokenSchema = z.object({
  userId: userIdSchema,
  tokenId: z.string().trim().min(1, "Choose a token.").max(200),
});

export async function disableUserAction(input: { userId: string }): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = userOnlySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    setUserStatus({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      status: "disabled",
      ip: context.ip,
    }),
  );
}

export async function enableUserAction(input: { userId: string }): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = userOnlySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    setUserStatus({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      status: "active",
      ip: context.ip,
    }),
  );
}

export async function signOutEverywhereAction(input: {
  userId: string;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = userOnlySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    signOutUserEverywhere({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      ip: context.ip,
    }),
  );
}

export async function resendUserVerificationAction(input: {
  userId: string;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = userOnlySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    await resendUserVerificationEmail({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      appUrl: context.appUrl,
      ip: context.ip,
    }),
  );
}

export async function sendUserPasswordResetAction(input: {
  userId: string;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = userOnlySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    await sendUserPasswordResetEmail({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      appUrl: context.appUrl,
      ip: context.ip,
    }),
  );
}

export async function revokeUserApiTokenAction(input: {
  userId: string;
  tokenId: string;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = tokenSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    revokeUserApiToken({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      tokenId: parsed.data.tokenId,
      ip: context.ip,
    }),
  );
}

export async function revokeAllUserApiTokensAction(input: {
  userId: string;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = userOnlySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    revokeAllUserApiTokens({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      ip: context.ip,
    }),
  );
}

const autoApplySchema = z.object({
  userId: userIdSchema,
  off: z.boolean({ error: "Choose on or off." }),
});

export async function setUserAgentAutoApplyOffAction(input: {
  userId: string;
  off: boolean;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = autoApplySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    setUserAgentAutoApplyOff({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      off: parsed.data.off,
      ip: context.ip,
    }),
  );
}

const dailyCapSchema = z.object({
  userId: userIdSchema,
  dailyCap: z
    .number({ error: "Enter a daily cap." })
    .int("Use a whole number.")
    .min(1, `Set a daily cap between 1 and ${AGENT_DAILY_CAP_MAX}.`)
    .max(AGENT_DAILY_CAP_MAX, `Set a daily cap between 1 and ${AGENT_DAILY_CAP_MAX}.`)
    .nullable(),
});

export async function setUserAgentDailyCapAction(input: {
  userId: string;
  dailyCap: number | null;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = dailyCapSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    setUserAgentDailyCap({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      dailyCap: parsed.data.dailyCap,
      ip: context.ip,
    }),
  );
}

const deleteSchema = z.object({
  userId: userIdSchema,
  confirmEmail: z.string().max(254),
});

export async function deleteUserAction(input: {
  userId: string;
  confirmEmail: string;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = deleteSchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    await deleteUserByAdmin({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      confirmEmail: parsed.data.confirmEmail,
      ip: context.ip,
    }),
  );
}

export async function cancelScheduledDeletionAction(input: {
  userId: string;
}): Promise<AdminUserActionResult> {
  const context = await adminRequestContext();
  if ("error" in context) return context;
  const parsed = userOnlySchema.safeParse(input);
  if (!parsed.success) return validationError(parsed.error);
  return toResult(
    await cancelScheduledUserDeletion({
      actorId: context.adminId,
      targetId: parsed.data.userId,
      ip: context.ip,
    }),
  );
}
