import type { LoginMethod, LoginReason } from "@/server/system/schema";

const DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
});

const DATETIME_FORMAT = new Intl.DateTimeFormat("en-IN", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatIstDate(date: Date | null | undefined): string {
  if (!date) return "—";
  return DATE_FORMAT.format(date);
}

export function formatIstDateTime(date: Date | null | undefined): string {
  if (!date) return "—";
  return DATETIME_FORMAT.format(date);
}

export function formatRelative(date: Date | null | undefined, now: Date): string {
  if (!date) return "Never";
  const diffMs = Math.max(0, now.getTime() - date.getTime());
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 1) return "Just now";
  if (minutes === 1) return "1 min ago";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 h ago" : `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return days === 1 ? "1 day ago" : `${days} days ago`;
  return formatIstDate(date);
}

export const LOGIN_METHOD_LABELS: Record<LoginMethod, string> = {
  google: "Google",
  password: "Password",
  owner_password: "Owner password",
};

export const LOGIN_REASON_LABELS: Record<LoginReason, string> = {
  ok: "Signed in",
  wrong_password: "Wrong password",
  unverified: "Email unverified",
  disabled: "Account disabled",
  deletion_due: "Deletion due",
  rate_limited: "Rate limited",
  not_allowed: "Not allowed",
  failed: "Failed",
};

const EMAIL_STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  sending: "Sending",
  sent: "Sent",
  failed: "Failed",
  dead: "Not sent",
};

export function emailStatusLabel(status: string): string {
  return EMAIL_STATUS_LABELS[status] ?? status;
}

export function emailTemplateLabel(template: string): string {
  switch (template) {
    case "verify_email":
      return "Verify email";
    case "welcome":
      return "Welcome";
    case "password_reset":
      return "Password reset";
    case "password_changed":
      return "Password changed";
    case "account_deleted":
      return "Account deleted";
    case "account_deletion_scheduled":
      return "Account deletion scheduled";
    default:
      return template;
  }
}

export function formatCount(value: number): string {
  return new Intl.NumberFormat("en-IN").format(value);
}
