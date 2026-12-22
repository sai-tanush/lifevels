export { enqueueEmail, processEmailOutbox, type OutboxResult } from "./outbox";
export { sendNow } from "./send";
export { isEmailConfigured } from "./providers/config";
export { EmailSendError } from "./providers/types";
export type { EmailMessage, EmailTemplate, EmailVariables } from "./types";
export { EMAIL_TEMPLATES } from "./types";
