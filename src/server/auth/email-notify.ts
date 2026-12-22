import { enqueueEmail, isEmailConfigured } from "@/server/email";
import type { EmailTemplate, EmailVariables } from "@/server/email";

/** Queues a transactional email if email is configured; never throws into auth flows. */
export async function queueAuthEmail({
  to,
  template,
  variables,
  userId = null,
}: {
  to: string;
  template: EmailTemplate;
  variables: EmailVariables;
  userId?: string | null;
}): Promise<boolean> {
  if (!isEmailConfigured()) return false;
  try {
    const result = await enqueueEmail({ to, template, variables, userId });
    return result.queued;
  } catch (error) {
    console.error(
      `[auth] couldn't queue ${template} email:`,
      error instanceof Error ? error.message : "unknown error",
    );
    return false;
  }
}

export function displayNameFor(user: { name?: string | null; email: string }): string {
  const name = user.name?.trim();
  if (name) return name;
  const local = user.email.split("@")[0]?.trim();
  return local || "there";
}

export function formatAuthTimestamp(date: Date, timeZone = "Asia/Kolkata"): string {
  try {
    return new Intl.DateTimeFormat("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone,
      timeZoneName: "short",
    }).format(date);
  } catch {
    return `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
  }
}

export function trimAppUrl(appUrl: string): string {
  return appUrl.trim().replace(/\/+$/, "");
}
