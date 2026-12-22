import type { EmailVariables } from "../types";
import {
  MSG91_TEMPLATE_ENV_VARS,
  readMsg91Config,
  type Msg91Config,
} from "./config";
import {
  EmailSendError,
  type EmailProvider,
  type EmailSendResult,
  type RenderedEmail,
} from "./types";

export const MSG91_TIMEOUT_MS = 10_000;

export type Msg91Payload = {
  recipients: Array<{
    to: Array<{ name: string; email: string }>;
    variables: EmailVariables;
  }>;
  from: { name: string; email: string };
  domain: string;
  template_id: string;
  reply_to?: Array<{ email: string }>;
};

export type Msg91PayloadConfig = Pick<
  Msg91Config,
  "domain" | "fromEmail" | "fromName" | "replyTo"
> & { templateId: string };

/**
 * Pure mapping to the MSG91 Send Email API body.
 * Verified against https://docs.msg91.com/email/send-email-with-handlebars
 * (fields: from {name,email}, domain, reply_to [{email}], recipients [{to:[{name,email}], variables}], template_id).
 */
export function buildMsg91Payload(
  rendered: RenderedEmail,
  config: Msg91PayloadConfig,
): Msg91Payload {
  const recipientName = String(rendered.variables.name ?? "");
  const payload: Msg91Payload = {
    recipients: [
      {
        to: [{ name: recipientName, email: rendered.to }],
        variables: {
          ...rendered.variables,
          subject: rendered.subject,
        },
      },
    ],
    from: { name: config.fromName, email: config.fromEmail },
    domain: config.domain,
    template_id: config.templateId,
  };
  if (config.replyTo) {
    payload.reply_to = [{ email: config.replyTo }];
  }
  return payload;
}

type Msg91Response = {
  status?: string;
  hasError?: boolean;
  errors?: unknown;
  message?: string;
  data?: {
    unique_id?: string;
    message_id?: string;
    data?: { unique_id?: string; message_id?: string };
  };
};

export function createMsg91Provider(env: Record<string, string | undefined> = process.env): EmailProvider {
  return {
    name: "msg91",
    async send(rendered: RenderedEmail): Promise<EmailSendResult> {
      const config = readMsg91Config(env);
      const templateId = config.templateIds[rendered.template]?.trim();
      if (!templateId) {
        const envName = MSG91_TEMPLATE_ENV_VARS[rendered.template];
        throw new EmailSendError(
          `No MSG91 template id configured for "${rendered.template}". Set ${envName}.`,
          { retryable: false },
        );
      }
      if (!config.authKey || !config.domain || !config.fromEmail) {
        throw new EmailSendError(
          "MSG91 email is not fully configured. Set MSG91_AUTH_KEY, MSG91_EMAIL_DOMAIN and MSG91_FROM_EMAIL.",
          { retryable: false },
        );
      }

      const payload = buildMsg91Payload(rendered, {
        domain: config.domain,
        fromEmail: config.fromEmail,
        fromName: config.fromName,
        replyTo: config.replyTo,
        templateId,
      });
      const base = config.apiBase.replace(/\/+$/, "");
      const url = `${base}/api/v5/email/send`;

      let response: Response;
      try {
        response = await fetch(url, {
          method: "POST",
          headers: {
            authkey: config.authKey,
            accept: "application/json",
            "content-type": "application/json",
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(MSG91_TIMEOUT_MS),
        });
      } catch (error) {
        const name = error instanceof Error ? error.name : "";
        if (name === "TimeoutError" || name === "AbortError") {
          throw new EmailSendError("MSG91 request timed out after 10 seconds.", {
            retryable: true,
          });
        }
        throw new EmailSendError("MSG91 request failed (network error).", { retryable: true });
      }

      if (!response.ok) {
        // Never keep the response body: it can echo request or account details.
        try {
          await response.text();
        } catch {
          // ignore body drain failures
        }
        const retryable = response.status === 429 || response.status >= 500;
        throw new EmailSendError(`MSG91 send failed with HTTP ${response.status}.`, {
          retryable,
          status: response.status,
        });
      }

      let json: Msg91Response | null = null;
      try {
        json = (await response.json()) as Msg91Response;
      } catch {
        json = null;
      }

      if (json?.hasError || (json?.status && json.status.toLowerCase() !== "success")) {
        throw new EmailSendError("MSG91 rejected the send request.", {
          retryable: false,
          status: response.status,
        });
      }

      const messageId =
        json?.data?.unique_id ??
        json?.data?.message_id ??
        json?.data?.data?.unique_id ??
        json?.data?.data?.message_id;
      return messageId ? { messageId } : {};
    },
  };
}
