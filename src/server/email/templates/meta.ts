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
    subject: "Confirm your email for Lifevels",
    preheader: "Confirm this address to finish creating your Lifevels account.",
    requiredVariables: ["name", "verifyUrl", "expiresInHours", "appUrl"],
    urlVariables: ["verifyUrl", "appUrl"],
    reason: "create a Lifevels account",
    footer:
      "You got this email because someone used this address to create a Lifevels account. If that wasn't you, you can ignore it.",
  },
  welcome: {
    subject: "You're in. Welcome to Lifevels",
    preheader: "Three things to do first in Lifevels.",
    requiredVariables: ["name", "appUrl"],
    urlVariables: ["appUrl"],
    reason: "create a Lifevels account",
    footer:
      "You got this email because someone used this address to create a Lifevels account. If that wasn't you, you can ignore it.",
  },
  password_reset: {
    subject: "Reset your Lifevels password",
    preheader: "Choose a new password for Lifevels. The link expires soon.",
    requiredVariables: ["name", "resetUrl", "expiresInMinutes", "appUrl"],
    urlVariables: ["resetUrl", "appUrl"],
    reason: "ask for a Lifevels password reset",
    footer:
      "You got this email because someone used this address to ask for a Lifevels password reset. If that wasn't you, you can ignore it.",
  },
  password_changed: {
    subject: "Your Lifevels password was changed",
    preheader: "Your Lifevels password was changed.",
    requiredVariables: ["name", "changedAt", "appUrl"],
    urlVariables: ["appUrl"],
    reason: "change the password of a Lifevels account",
    footer: "Your Lifevels password was just changed. If that wasn't you, reset your password now.",
  },
  account_deleted: {
    subject: "Your Lifevels account was deleted",
    preheader: "A confirmation that your Lifevels account was deleted.",
    requiredVariables: ["name", "deletedAt"],
    urlVariables: [],
    reason: "delete a Lifevels account",
    footer:
      "You got this email because someone used this address to delete a Lifevels account. If that wasn't you, you can ignore it.",
  },
  account_deletion_scheduled: {
    subject: "Your Lifevels account is scheduled for deletion",
    preheader: "Your account will be deleted in 24 hours unless you sign in to cancel.",
    requiredVariables: ["name", "deletionAt", "loginUrl"],
    urlVariables: ["loginUrl"],
    reason: "schedule the deletion of a Lifevels account",
    footer:
      "You got this email because someone asked to delete a Lifevels account. If that wasn't you, sign in before the deletion time to cancel.",
  },
};

export function getTemplateMeta(template: EmailTemplate): EmailTemplateMeta {
  return EMAIL_TEMPLATE_META[template];
}
