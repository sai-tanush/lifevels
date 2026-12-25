export const EMAIL_TEMPLATES = [
  "verify_email",
  "welcome",
  "password_reset",
  "password_changed",
  "account_deleted",
  "account_deletion_scheduled",
] as const;

export type EmailTemplate = (typeof EMAIL_TEMPLATES)[number];

export type EmailVariables = Record<string, string | number>;

export type EmailMessage = {
  to: string;
  template: EmailTemplate;
  variables: EmailVariables;
  userId?: string | null;
};

export function isEmailTemplate(value: string): value is EmailTemplate {
  return (EMAIL_TEMPLATES as readonly string[]).includes(value);
}
