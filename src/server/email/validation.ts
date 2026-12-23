import { validateEmailVariables } from "./render";
import {
  isEmailTemplate,
  type EmailMessage,
  type EmailVariables,
} from "./types";

export function normalizeRecipient(address: string): string {
  return address.trim().toLowerCase();
}

export function validateEmailMessage(msg: EmailMessage): {
  to: string;
  variables: EmailVariables;
} {
  if (!msg || typeof msg.to !== "string" || !msg.to.trim()) {
    throw new TypeError("Email message needs a recipient address.");
  }
  if (!isEmailTemplate(msg.template)) {
    throw new TypeError(`Unknown email template "${String(msg.template)}".`);
  }
  if (!msg.variables || typeof msg.variables !== "object") {
    throw new TypeError(`Email template "${msg.template}" needs a variables object.`);
  }
  const variables = msg.variables;
  validateEmailVariables(msg.template, variables);
  return { to: normalizeRecipient(msg.to), variables };
}
