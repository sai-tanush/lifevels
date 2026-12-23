import { truncateIp } from "@/server/admin/login-events";
import { recordAdminAudit } from "@/server/admin/audit";
import { maskEmail } from "@/server/email/mask";
import { runJobNow } from "@/server/jobs/scheduler";
import { getJob } from "@/server/jobs/registry";
import { hitAuthAttempt } from "@/server/system/auth-attempts";
import {
  addAllowlistEmail,
  normalizeSignupEmail,
  removeAllowlistEmail,
  resetSignupPolicy,
  saveSignupPolicy,
  type EffectiveSignupPolicy,
  type SignupMode,
} from "./signup-policy";
import { retryOutboxRow } from "./email";
import { setMaintenanceBannerValue } from "./maintenance";
import { clearAuthAttempts, type RateLimitClearScope } from "./rate-limits";
import { getLatestSystemJobRun } from "./job-runs";

export const ADMIN_JOB_RUN_LIMIT = 5;
export const ADMIN_JOB_RUN_WINDOW_MS = 60_000;

export type AdminActionActor = {
  actorId: string;
  ip?: string | null;
  now?: Date;
};

function actionTime(input: { now?: Date }): Date {
  return input.now ?? new Date();
}

export type BannerCoreResult = { ok: true; banner: string | null };

export function setMaintenanceBannerCore(
  input: AdminActionActor & { text: unknown },
): BannerCoreResult {
  const now = actionTime(input);
  const banner = setMaintenanceBannerValue(input.text, now);
  recordAdminAudit({
    actorId: input.actorId,
    action: banner ? "system.banner.set" : "system.banner.clear",
    targetType: "system",
    targetId: "maintenance_banner",
    detail: { present: Boolean(banner), length: banner?.length ?? 0 },
    ip: input.ip,
    now,
  });
  return { ok: true, banner };
}

export type ClearRateLimitCoreResult =
  | { ok: true; cleared: number }
  | { ok: false; error: string };

export function clearRateLimitsCore(
  input: AdminActionActor & { scope: RateLimitClearScope; value?: string },
): ClearRateLimitCoreResult {
  const scope = input.scope;
  const value = (input.value ?? "").trim();
  if (scope === "ip" && !value) return { ok: false, error: "Enter an IP address or prefix." };
  if (scope === "email") {
    const email = normalizeSignupEmail(value);
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return { ok: false, error: "Enter a valid email address." };
    }
  }
  const now = actionTime(input);
  const result = clearAuthAttempts(scope, value);
  let target: string | null = null;
  if (scope === "email") target = maskEmail(normalizeSignupEmail(value));
  if (scope === "ip") target = truncateIp(value.split("/")[0]?.trim() ?? "") ?? "ip prefix";
  recordAdminAudit({
    actorId: input.actorId,
    action: "system.rate_limit.clear",
    targetType: "auth_attempts",
    targetId: scope,
    detail: { scope, cleared: result.cleared, target },
    ip: input.ip,
    now,
  });
  return { ok: true, cleared: result.cleared };
}

export type RetryEmailCoreResult =
  | { ok: true }
  | { ok: false; error: string };

export function retryEmailCore(input: AdminActionActor & { id: string }): RetryEmailCoreResult {
  const now = actionTime(input);
  const id = input.id.trim();
  const result = retryOutboxRow(id, now);
  recordAdminAudit({
    actorId: input.actorId,
    action: "system.email.retry",
    targetType: "email_outbox",
    targetId: id.slice(0, 200) || null,
    detail: { outcome: result.ok ? "queued" : result.reason },
    ip: input.ip,
    now,
  });
  if (!result.ok) {
    return {
      ok: false,
      error: result.reason === "not_found" ? "Email not found." : "Only failed or dead emails can be retried.",
    };
  }
  return { ok: true };
}

export type RunJobCoreResult =
  | { ok: true; status: string; message: string }
  | { ok: false; error: string; rateLimited?: boolean };

export async function runGlobalJobCore(
  input: AdminActionActor & { name: string },
): Promise<RunJobCoreResult> {
  const name = input.name.trim();
  const job = getJob(name);
  if (!job) return { ok: false, error: "Unknown job." };
  if (job.perUser) return { ok: false, error: "Only global jobs can be run here." };
  const now = actionTime(input);
  const limit = hitAuthAttempt(
    `admin:job-run:${input.actorId}`,
    ADMIN_JOB_RUN_LIMIT,
    ADMIN_JOB_RUN_WINDOW_MS,
    now,
  );
  if (!limit.allowed) {
    return { ok: false, error: "Too many manual runs. Wait a minute.", rateLimited: true };
  }
  let runError: string | null = null;
  try {
    await runJobNow(name, now);
  } catch (error) {
    runError = error instanceof Error ? error.message : String(error);
  }
  const latest = getLatestSystemJobRun(name);
  const status = latest?.status ?? "error";
  recordAdminAudit({
    actorId: input.actorId,
    action: "system.job.run",
    targetType: "job",
    targetId: name,
    detail: { status },
    ip: input.ip,
    now,
  });
  if (runError) return { ok: false, error: "Could not run the job." };
  if (status === "error") {
    return { ok: true, status, message: "Job ran but reported an error." };
  }
  if (status === "skipped") return { ok: true, status, message: "Job skipped itself." };
  return { ok: true, status, message: `Job finished: ${status}.` };
}

export type SignupPolicyCoreResult =
  | { ok: true; policy: EffectiveSignupPolicy; changed?: boolean }
  | { ok: false; error: string };

export function saveSignupPolicyCore(
  input: AdminActionActor & { mode: SignupMode; maxUsers: number | null },
): SignupPolicyCoreResult {
  const now = actionTime(input);
  const result = saveSignupPolicy({ mode: input.mode, maxUsers: input.maxUsers });
  if (!result.ok) return result;
  recordAdminAudit({
    actorId: input.actorId,
    action: "system.signup_policy.save",
    targetType: "signup_policy",
    targetId: "policy",
    detail: {
      mode: result.policy.mode,
      maxUsers: result.policy.maxUsers,
      allowlistCount: result.policy.allowedEmails.length,
    },
    ip: input.ip,
    now,
  });
  return { ok: true, policy: result.policy };
}

export function inviteEmailCore(
  input: AdminActionActor & { email: string },
): SignupPolicyCoreResult {
  const now = actionTime(input);
  const email = normalizeSignupEmail(input.email);
  const result = addAllowlistEmail(email);
  if (!result.ok) return result;
  recordAdminAudit({
    actorId: input.actorId,
    action: "system.signup_policy.invite",
    targetType: "signup_policy",
    targetId: "allowlist",
    detail: {
      email,
      added: result.changed,
      allowlistCount: result.policy.allowedEmails.length,
    },
    ip: input.ip,
    now,
  });
  return { ok: true, policy: result.policy, changed: result.changed };
}

export function removeAllowlistEmailCore(
  input: AdminActionActor & { email: string },
): SignupPolicyCoreResult {
  const now = actionTime(input);
  const email = normalizeSignupEmail(input.email);
  const result = removeAllowlistEmail(email);
  if (!result.ok) return result;
  recordAdminAudit({
    actorId: input.actorId,
    action: "system.signup_policy.remove",
    targetType: "signup_policy",
    targetId: "allowlist",
    detail: {
      email,
      removed: result.changed,
      allowlistCount: result.policy.allowedEmails.length,
    },
    ip: input.ip,
    now,
  });
  return { ok: true, policy: result.policy, changed: result.changed };
}

export function resetSignupPolicyCore(input: AdminActionActor): SignupPolicyCoreResult {
  const now = actionTime(input);
  const policy = resetSignupPolicy();
  recordAdminAudit({
    actorId: input.actorId,
    action: "system.signup_policy.reset",
    targetType: "signup_policy",
    targetId: "policy",
    detail: {
      mode: policy.mode,
      maxUsers: policy.maxUsers,
      allowlistCount: policy.allowedEmails.length,
    },
    ip: input.ip,
    now,
  });
  return { ok: true, policy };
}
