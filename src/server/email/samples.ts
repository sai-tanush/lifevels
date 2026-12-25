import type { EmailTemplate, EmailVariables } from "./types";

const DEFAULT_APP_URL = "https://lifevels.example.com";

/** Deterministic sample variables for previews, exports and the CLI test script. */
export function sampleVariables(
  template: EmailTemplate,
  appUrl: string = DEFAULT_APP_URL,
): EmailVariables {
  const base = appUrl.replace(/\/+$/, "");
  switch (template) {
    case "verify_email":
      return {
        name: "Ari",
        verifyUrl: `${base}/verify-email?token=sample-token`,
        expiresInHours: 24,
        appUrl: base,
      };
    case "welcome":
      return { name: "Ari", appUrl: base };
    case "password_reset":
      return {
        name: "Ari",
        resetUrl: `${base}/reset-password?token=sample-token`,
        expiresInMinutes: 60,
        appUrl: base,
      };
    case "password_changed":
      return { name: "Ari", changedAt: "22 Dec 2026, 10:30 IST", appUrl: base };
    case "account_deleted":
      return { name: "Ari", deletedAt: "22 Dec 2026, 10:30 IST" };
    case "account_deletion_scheduled":
      return { name: "Ari", deletionAt: "23 Dec 2026, 10:30 IST", loginUrl: `${base}/login` };
  }
}
