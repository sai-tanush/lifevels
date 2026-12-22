import {
  isMsg91Configured,
  missingMsg91Keys,
  readMsg91Config,
  resolveEmailProvider,
  MSG91_TEMPLATE_ENV_VARS,
} from "./config";
import { createLogProvider } from "./log";
import { createMsg91Provider } from "./msg91";
import type { EmailProvider } from "./types";

export { EmailSendError } from "./types";
export type { EmailProvider, EmailSendResult, RenderedEmail } from "./types";
export { buildMsg91Payload, createMsg91Provider, MSG91_TIMEOUT_MS } from "./msg91";
export { createLogProvider, DEFAULT_DEV_MAIL_DIR, resolveDevMailDir } from "./log";
export {
  isEmailConfigured,
  isLogProviderAllowed,
  isMsg91Configured,
  missingMsg91Keys,
  MSG91_TEMPLATE_ENV_VARS,
  readMsg91Config,
  resolveEmailProvider,
  type EmailProviderKind,
  type Msg91Config,
} from "./config";

/** Returns the active provider, or null when email is off / misconfigured. */
export function getActiveEmailProvider(
  env: Record<string, string | undefined> = process.env,
): EmailProvider | null {
  const kind = resolveEmailProvider(env);
  if (kind === "msg91") {
    if (!isMsg91Configured(env)) return null;
    return createMsg91Provider(env);
  }
  if (kind === "log") {
    return createLogProvider(env);
  }
  return null;
}

/** Clear, secret-free explanation of why email is not available. */
export function explainEmailUnavailable(
  env: Record<string, string | undefined> = process.env,
): string {
  const kind = resolveEmailProvider(env);
  if (kind === "msg91") {
    const missing = missingMsg91Keys(env);
    if (missing.length > 0) {
      return `MSG91 email is partially configured; missing ${missing.join(", ")}.`;
    }
    return "MSG91 email is not configured.";
  }
  if (kind === "log") {
    return "The log email provider is disabled in production.";
  }
  if (env.NODE_ENV === "production") {
    return "Email is off: sign-up and password reset are disabled. Set MSG91_AUTH_KEY and the other MSG91 settings.";
  }
  return "Email is not configured.";
}

export function readMsg91TemplateId(
  template: keyof typeof MSG91_TEMPLATE_ENV_VARS,
  env: Record<string, string | undefined> = process.env,
): string | null {
  return readMsg91Config(env).templateIds[template] ?? null;
}
