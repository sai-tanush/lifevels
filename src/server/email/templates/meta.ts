import type { EmailTemplate } from "../types";

export type EmailTemplateMeta = {
  subject: string;
  preheader: string;
  /** Required variables, in the order they are documented. Single source of truth. */
  requiredVariables: readonly string[];
  /** Variables that must be http(s) URLs. */
  urlVariables: readonly string[];
  /** Short reason phrase used in documentation and previews. */
  reason: string;
  /** Footer sentence explaining why the recipient got the email. */
  footer: string;
};

export const EMAIL_TEMPLATE_META: Record<EmailTemplate, EmailTemplateMeta> = {
  verify_email: {
    subject: "Confirm your email for Planvell",
    preheader: "Confirm this address to finish creating your Planvell account.",
    requiredVariables: ["name", "verifyUrl", "expiresInHours", "appUrl"],
    urlVariables: ["verifyUrl", "appUrl"],
    reason: "create a Planvell account",
    footer:
      "You got this email because someone used this address to create a Planvell account. If that wasn't you, you can ignore it.",
  },
  welcome: {
    subject: "You're in. Welcome to Planvell",
    preheader: "Three things to do first in Planvell.",
    requiredVariables: ["name", "appUrl"],
    urlVariables: ["appUrl"],
    reason: "create a Planvell account",
    footer:
      "You got this email because someone used this address to create a Planvell account. If that wasn't you, you can ignore it.",
  },
  password_reset: {
    subject: "Reset your Planvell password",
    preheader: "Choose a new password for Planvell. The link expires soon.",
    requiredVariables: ["name", "resetUrl", "expiresInMinutes", "appUrl"],
    urlVariables: ["resetUrl", "appUrl"],
    reason: "ask for a Planvell password reset",
    footer:
      "You got this email because someone used this address to ask for a Planvell password reset. If that wasn't you, you can ignore it.",
  },
  password_changed: {
    subject: "Your Planvell password was changed",
    preheader: "Your Planvell password was changed.",
    requiredVariables: ["name", "changedAt", "appUrl"],
    urlVariables: ["appUrl"],
    reason: "change the password of a Planvell account",
    footer: "Your Planvell password was just changed. If that wasn't you, reset your password now.",
  },
  account_deleted: {
    subject: "Your Planvell account was deleted",
    preheader: "A confirmation that your Planvell account was deleted.",
    requiredVariables: ["name", "deletedAt"],
    urlVariables: [],
    reason: "delete a Planvell account",
    footer:
      "You got this email because someone used this address to delete a Planvell account. If that wasn't you, you can ignore it.",
  },
};

export function getTemplateMeta(template: EmailTemplate): EmailTemplateMeta {
  return EMAIL_TEMPLATE_META[template];
}
