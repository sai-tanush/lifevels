import type { EmailTemplate, EmailVariables } from "../types";

export type RenderedEmail = {
  to: string;
  subject: string;
  html: string;
  text: string;
  template: EmailTemplate;
  variables: EmailVariables;
};

export type EmailSendResult = { messageId?: string };

export interface EmailProvider {
  name: string;
  send(rendered: RenderedEmail): Promise<EmailSendResult>;
}

export class EmailSendError extends Error {
  readonly retryable: boolean;
  readonly status?: number;

  constructor(message: string, options: { retryable: boolean; status?: number }) {
    super(message);
    this.name = "EmailSendError";
    this.retryable = options.retryable;
    this.status = options.status;
  }
}
