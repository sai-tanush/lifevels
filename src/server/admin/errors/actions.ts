"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { clientIpFromHeaders } from "@/lib/auth/http";
import { recordAdminAudit } from "@/server/admin/audit";
import { assertSuperAdminAction } from "@/server/admin/guard";
import { systemDb } from "@/server/system/client";
import { appErrors, type AppErrorStatus } from "@/server/system/schema";

export type ErrorAction = "resolve" | "ignore" | "reopen";

const errorIdSchema = z.string().trim().min(1).max(200);

async function requestIp(): Promise<string | null> {
  try {
    return clientIpFromHeaders(await headers());
  } catch {
    return null;
  }
}

function revalidateErrors(id: string): void {
  try {
    revalidatePath("/admin/errors");
  } catch {
    // outside a Next request scope (unit tests)
  }
  try {
    revalidatePath(`/admin/errors/${id}`);
  } catch {
    // outside a Next request scope (unit tests)
  }
}

async function applyErrorAction(rawId: unknown, action: ErrorAction): Promise<void> {
  const admin = await assertSuperAdminAction();
  const parsed = errorIdSchema.safeParse(typeof rawId === "string" ? rawId : "");
  if (!parsed.success) return;
  const id = parsed.data;

  const row = systemDb.select().from(appErrors).where(eq(appErrors.id, id)).get();
  if (!row) return;

  const now = new Date();
  const nextStatus: AppErrorStatus =
    action === "resolve" ? "resolved" : action === "ignore" ? "ignored" : "open";
  const nextResolvedAt = action === "resolve" ? now : null;

  systemDb
    .update(appErrors)
    .set({ status: nextStatus, resolvedAt: nextResolvedAt })
    .where(eq(appErrors.id, id))
    .run();

  recordAdminAudit({
    actorId: admin.id,
    action: `error.${action}`,
    targetType: "app_error",
    targetId: id,
    detail: {
      source: row.source,
      previousStatus: row.status,
      status: nextStatus,
      regressed: row.resolvedAt !== null && row.status === "resolved" && action === "resolve",
    },
    ip: await requestIp(),
    now,
  });

  revalidateErrors(id);
}

/** Marks an error resolved (audited) and stamps `resolved_at`. */
export async function resolveErrorAction(formData: FormData): Promise<void> {
  return applyErrorAction(formData.get("id"), "resolve");
}

/** Marks an error ignored (audited). */
export async function ignoreErrorAction(formData: FormData): Promise<void> {
  return applyErrorAction(formData.get("id"), "ignore");
}

/** Reopens an error manually (audited) and clears any regressed marker. */
export async function reopenErrorAction(formData: FormData): Promise<void> {
  return applyErrorAction(formData.get("id"), "reopen");
}
