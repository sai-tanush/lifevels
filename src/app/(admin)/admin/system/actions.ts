"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { AdminNotFoundError, assertSuperAdminAction } from "@/server/admin/guard";
import { requireRecentAuth } from "@/server/admin/recent-auth";
import { processEmailOutbox } from "@/server/email";
import { getAdminDemoStatus, removeAdminDemoData, seedAdminDemoData } from "@/server/admin/demo";
import {
  clearRateLimitsCore,
  inviteEmailCore,
  removeAllowlistEmailCore,
  resetSignupPolicyCore,
  retryEmailCore,
  runGlobalJobCore,
  saveSignupPolicyCore,
  setMaintenanceBannerCore,
} from "@/server/admin/system/actions-core";
import { friendlyValidationMessage } from "@/lib/validation-messages";
import type { RateLimitClearScope } from "@/server/admin/system/rate-limits";
import type { SignupMode } from "@/server/admin/system/signup-policy";

export type BannerActionState = {
  ok?: boolean;
  error?: string;
  needsReauth?: boolean;
  message?: string;
  banner?: string | null;
};

export type RateLimitActionState = {
  ok?: boolean;
  error?: string;
  needsReauth?: boolean;
  message?: string;
  cleared?: number;
};

export type RetryEmailActionState = {
  ok?: boolean;
  error?: string;
  needsReauth?: boolean;
  message?: string;
};

export type RunJobActionState = {
  ok?: boolean;
  error?: string;
  needsReauth?: boolean;
  message?: string;
  status?: string;
};

export type SignupActionState = {
  ok?: boolean;
  error?: string;
  needsReauth?: boolean;
  message?: string;
};

export type DemoDataActionState = {
  ok?: boolean;
  error?: string;
  needsReauth?: boolean;
  message?: string;
};

type Actor = { ok: true; adminId: string; ip: string } | { ok: false; error: string };
type RecentActor =
  { ok: true; adminId: string; ip: string } | { ok: false; error: string; needsReauth?: boolean };

async function getActor(): Promise<Actor> {
  try {
    const admin = await assertSuperAdminAction();
    const headerList = await headers();
    return { ok: true, adminId: admin.id, ip: clientIpFromHeaders(headerList) };
  } catch (error) {
    if (error instanceof AdminNotFoundError) return { ok: false, error: "Not found." };
    throw error;
  }
}

async function getRecentActor(): Promise<RecentActor> {
  const actor = await getActor();
  if (!actor.ok) return actor;
  if (!(await requireRecentAuth(actor.adminId))) {
    return {
      ok: false,
      error: "Confirm it's you to make this change, then try again.",
      needsReauth: true,
    };
  }
  return actor;
}

const formText = (formData: FormData, key: string): string => {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
};

const bannerInputSchema = z.object({
  text: z.string().max(4096, "Banner text is too long."),
});

const rateLimitInputSchema = z.object({
  scope: z.enum(["ip", "email", "all"]).catch("ip"),
  value: z.string().max(300, "That value is too long."),
});

const retryEmailInputSchema = z.object({
  id: z.string().trim().min(1, "Choose an email to retry.").max(200, "That email id is too long."),
});

const runJobInputSchema = z.object({
  name: z.string().trim().min(1, "Choose a job.").max(120, "That job name is too long."),
});

const demoDataInputSchema = z.object({
  confirm: z.string().trim().max(32, "Check the request and try again.").optional(),
});

function revalidateSystem(): void {
  revalidatePath("/admin/system");
  revalidatePath("/", "layout");
}

export async function updateBannerAction(
  _prev: BannerActionState | undefined,
  formData: FormData,
): Promise<BannerActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const parsed = bannerInputSchema.safeParse({ text: formText(formData, "text") });
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the banner text." }) };
  }
  const result = setMaintenanceBannerCore({
    actorId: actor.adminId,
    ip: actor.ip,
    text: parsed.data.text,
  });
  revalidateSystem();
  return {
    ok: true,
    banner: result.banner,
    message: result.banner ? "Banner saved." : "Banner cleared.",
  };
}

export async function clearRateLimitAction(
  _prev: RateLimitActionState | undefined,
  formData: FormData,
): Promise<RateLimitActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const parsed = rateLimitInputSchema.safeParse({
    scope: formText(formData, "scope") || "ip",
    value: formText(formData, "value"),
  });
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the request and try again." }) };
  }
  const scope: RateLimitClearScope = parsed.data.scope;
  const result = clearRateLimitsCore({
    actorId: actor.adminId,
    ip: actor.ip,
    scope,
    value: parsed.data.value,
  });
  if (!result.ok) return { error: result.error };
  revalidateSystem();
  return {
    ok: true,
    cleared: result.cleared,
    message:
      result.cleared > 0
        ? `Cleared ${result.cleared} rate-limit key(s).`
        : "No matching rate-limit keys.",
  };
}

export async function retryEmailAction(
  _prev: RetryEmailActionState | undefined,
  formData: FormData,
): Promise<RetryEmailActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const parsed = retryEmailInputSchema.safeParse({ id: formText(formData, "id") });
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Choose an email to retry." }) };
  }
  const result = retryEmailCore({
    actorId: actor.adminId,
    ip: actor.ip,
    id: parsed.data.id,
  });
  if (!result.ok) return { error: result.error };
  revalidateSystem();
  setImmediate(() => {
    void processEmailOutbox().catch(() => {
      console.error("[admin] email retry processing failed.");
    });
  });
  return { ok: true, message: "Queued for retry." };
}

export async function runJobAction(
  _prev: RunJobActionState | undefined,
  formData: FormData,
): Promise<RunJobActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const parsed = runJobInputSchema.safeParse({ name: formText(formData, "name") });
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Choose a job." }) };
  }
  const result = await runGlobalJobCore({
    actorId: actor.adminId,
    ip: actor.ip,
    name: parsed.data.name,
  });
  revalidateSystem();
  if (!result.ok) return { error: result.error };
  return { ok: true, status: result.status, message: result.message };
}

export async function saveSignupPolicyAction(
  _prev: SignupActionState | undefined,
  formData: FormData,
): Promise<SignupActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const modeRaw = String(formData.get("mode") ?? "allowlist");
  if (modeRaw !== "open" && modeRaw !== "allowlist") {
    return { error: "Choose allowlist or open sign-up." };
  }
  const mode: SignupMode = modeRaw;
  const maxRaw = String(formData.get("maxUsers") ?? "").trim();
  let maxUsers: number | null = null;
  if (maxRaw) {
    const parsed = Number(maxRaw);
    if (!Number.isSafeInteger(parsed) || parsed < 1) {
      return { error: "MAX_USERS must be a whole number of 1 or more." };
    }
    maxUsers = parsed;
  }
  const result = saveSignupPolicyCore({
    actorId: actor.adminId,
    ip: actor.ip,
    mode,
    maxUsers,
  });
  if (!result.ok) return { error: result.error };
  revalidateSystem();
  return { ok: true, message: "Sign-up policy saved." };
}

export async function inviteEmailAction(
  _prev: SignupActionState | undefined,
  formData: FormData,
): Promise<SignupActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const result = inviteEmailCore({
    actorId: actor.adminId,
    ip: actor.ip,
    email: String(formData.get("email") ?? ""),
  });
  if (!result.ok) return { error: result.error };
  revalidateSystem();
  return {
    ok: true,
    message: result.changed ? "Added to the allowlist." : "Already on the allowlist.",
  };
}

export async function removeAllowlistEmailAction(
  _prev: SignupActionState | undefined,
  formData: FormData,
): Promise<SignupActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const result = removeAllowlistEmailCore({
    actorId: actor.adminId,
    ip: actor.ip,
    email: String(formData.get("email") ?? ""),
  });
  if (!result.ok) return { error: result.error };
  revalidateSystem();
  return {
    ok: true,
    message: result.changed ? "Removed from the allowlist." : "Not on the allowlist.",
  };
}

export async function resetSignupPolicyAction(
  _prev: SignupActionState | undefined,
  _formData: FormData,
): Promise<SignupActionState> {
  void _prev;
  void _formData;
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  resetSignupPolicyCore({ actorId: actor.adminId, ip: actor.ip });
  revalidateSystem();
  return { ok: true, message: "Using environment defaults again." };
}

export async function loadDemoDataAction(
  _prev: DemoDataActionState | undefined,
  formData: FormData,
): Promise<DemoDataActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const parsed = demoDataInputSchema.safeParse({
    confirm: formText(formData, "confirm") || undefined,
  });
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the request and try again." }) };
  }
  const result = seedAdminDemoData({ actorId: actor.adminId, ip: actor.ip, now: new Date() });
  revalidateSystem();
  const members = result.status.counts.users;
  return {
    ok: true,
    message: `Loaded ${members} sample member${members === 1 ? "" : "s"} and their demo activity.`,
  };
}

export async function removeDemoDataAction(
  _prev: DemoDataActionState | undefined,
  formData: FormData,
): Promise<DemoDataActionState> {
  const actor = await getRecentActor();
  if (!actor.ok) return { error: actor.error, needsReauth: actor.needsReauth };
  const parsed = demoDataInputSchema.safeParse({
    confirm: formText(formData, "confirm") || undefined,
  });
  if (!parsed.success) {
    return { error: friendlyValidationMessage(parsed.error, { fallback: "Check the request and try again." }) };
  }
  const before = getAdminDemoStatus();
  removeAdminDemoData({ actorId: actor.adminId, ip: actor.ip, now: new Date() });
  revalidateSystem();
  return {
    ok: true,
    message:
      before.counts.users > 0
        ? `Removed ${before.counts.users} demo member${before.counts.users === 1 ? "" : "s"} and their demo data.`
        : "No demo data was loaded.",
  };
}
