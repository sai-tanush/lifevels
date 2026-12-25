import type { EmailTemplate } from "../types";

type EnvSource = Record<string, string | undefined>;

function value(env: EnvSource, name: string): string {
  return env[name]?.trim() ?? "";
}

export const MSG91_DEFAULT_FROM_NAME = "Lifevels";
export const MSG91_DEFAULT_API_BASE = "https://control.msg91.com";

export const MSG91_TEMPLATE_ENV_VARS: Record<EmailTemplate, string> = {
  verify_email: "MSG91_TEMPLATE_VERIFY_EMAIL",
  welcome: "MSG91_TEMPLATE_WELCOME",
  password_reset: "MSG91_TEMPLATE_PASSWORD_RESET",
  password_changed: "MSG91_TEMPLATE_PASSWORD_CHANGED",
  account_deleted: "MSG91_TEMPLATE_ACCOUNT_DELETED",
  account_deletion_scheduled: "MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED",
};

/** Only the sign-up and password-reset emails are mandatory. */
export const MSG91_REQUIRED_TEMPLATES = [
  "verify_email",
  "password_reset",
] as const satisfies readonly EmailTemplate[];

/** Optional templates: a send fails non-retryably (row becomes dead) when its id is missing. */
export const MSG91_OPTIONAL_TEMPLATES = [
  "welcome",
  "password_changed",
  "account_deleted",
  "account_deletion_scheduled",
] as const satisfies readonly EmailTemplate[];

export type Msg91Config = {
  authKey: string;
  domain: string;
  fromEmail: string;
  fromName: string;
  replyTo: string;
  apiBase: string;
  templateIds: Partial<Record<EmailTemplate, string>>;
};

export function readMsg91Config(env: EnvSource = process.env): Msg91Config {
  const templateIds: Partial<Record<EmailTemplate, string>> = {};
  for (const [template, envName] of Object.entries(MSG91_TEMPLATE_ENV_VARS) as [
    EmailTemplate,
    string,
  ][]) {
    const id = value(env, envName);
    if (id) templateIds[template] = id;
  }
  return {
    authKey: value(env, "MSG91_AUTH_KEY"),
    domain: value(env, "MSG91_EMAIL_DOMAIN"),
    fromEmail: value(env, "MSG91_FROM_EMAIL"),
    fromName: value(env, "MSG91_FROM_NAME") || MSG91_DEFAULT_FROM_NAME,
    replyTo: value(env, "MSG91_REPLY_TO"),
    apiBase: value(env, "MSG91_API_BASE") || MSG91_DEFAULT_API_BASE,
    templateIds,
  };
}

/** Names of MSG91 settings that are missing (never values). */
export function missingMsg91Keys(env: EnvSource = process.env): string[] {
  const missing: string[] = [];
  if (!value(env, "MSG91_AUTH_KEY")) missing.push("MSG91_AUTH_KEY");
  if (!value(env, "MSG91_EMAIL_DOMAIN")) missing.push("MSG91_EMAIL_DOMAIN");
  if (!value(env, "MSG91_FROM_EMAIL")) missing.push("MSG91_FROM_EMAIL");
  for (const template of MSG91_REQUIRED_TEMPLATES) {
    const envName = MSG91_TEMPLATE_ENV_VARS[template];
    if (!value(env, envName)) missing.push(envName);
  }
  return missing;
}

export function isMsg91Configured(env: EnvSource = process.env): boolean {
  return missingMsg91Keys(env).length === 0;
}

/** The dev log provider is allowed outside production, or in the e2e suite (same rule as test-login). */
export function isLogProviderAllowed(env: EnvSource = process.env): boolean {
  if (env.NODE_ENV !== "production") return true;
  if (!value(env, "E2E_TEST_LOGIN_SECRET")) return false;
  return env.E2E_ALLOW_TEST_LOGIN === "1";
}

export type EmailProviderKind = "msg91" | "log" | "none";

export function resolveEmailProvider(env: EnvSource = process.env): EmailProviderKind {
  const raw = value(env, "EMAIL_PROVIDER").toLowerCase();
  if (raw === "msg91") return "msg91";
  if (raw === "log") return isLogProviderAllowed(env) ? "log" : "none";
  if (raw && raw !== "msg91" && raw !== "log") return "none";
  if (value(env, "MSG91_AUTH_KEY")) return "msg91";
  return isLogProviderAllowed(env) ? "log" : "none";
}

export function isEmailConfigured(env: EnvSource = process.env): boolean {
  const provider = resolveEmailProvider(env);
  if (provider === "msg91") return isMsg91Configured(env);
  if (provider === "log") return isLogProviderAllowed(env);
  return false;
}
