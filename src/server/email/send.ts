import { isAdminDemoEmail } from "@/lib/admin-demo";
import { EmailSendError, explainEmailUnavailable, getActiveEmailProvider } from "./providers";
import { renderEmail } from "./render";
import type { EmailMessage } from "./types";
import { validateEmailMessage } from "./validation";

/** Sends directly through the active provider (used by the CLI test script only). */
export async function sendNow(msg: EmailMessage): Promise<{ messageId?: string }> {
  const { to, variables } = validateEmailMessage(msg);
  if (isAdminDemoEmail(to)) {
    throw new EmailSendError("Demo recipients are never sent.", { retryable: false });
  }
  const rendered = renderEmail(msg.template, variables);
  const provider = getActiveEmailProvider();
  if (!provider) {
    throw new EmailSendError(explainEmailUnavailable(), { retryable: false });
  }
  return provider.send({
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    template: msg.template,
    variables,
  });
}
