import fs from "node:fs";
import path from "node:path";
import { maskEmail } from "../mask";
import { isLogProviderAllowed } from "./config";
import {
  EmailSendError,
  type EmailProvider,
  type EmailSendResult,
  type RenderedEmail,
} from "./types";

export const DEFAULT_DEV_MAIL_DIR = "./data/dev-mail";

export function resolveDevMailDir(env: Record<string, string | undefined> = process.env): string {
  const raw = env.DEV_MAIL_DIR?.trim();
  const dir = raw || DEFAULT_DEV_MAIL_DIR;
  return path.isAbsolute(dir) ? dir : path.resolve(process.cwd(), dir);
}

function nextEpochFile(dir: string, template: string): string {
  let epoch = Date.now();
  while (fs.existsSync(path.join(dir, `${epoch}-${template}.json`))) {
    epoch += 1;
  }
  return path.join(dir, `${epoch}-${template}.json`);
}

export function createLogProvider(env: Record<string, string | undefined> = process.env): EmailProvider {
  return {
    name: "log",
    async send(rendered: RenderedEmail): Promise<EmailSendResult> {
      if (!isLogProviderAllowed(env)) {
        throw new EmailSendError("The log email provider is disabled in production.", {
          retryable: false,
        });
      }
      const dir = resolveDevMailDir(env);
      fs.mkdirSync(dir, { recursive: true });
      const file = nextEpochFile(dir, rendered.template);
      const payload = {
        to: rendered.to,
        template: rendered.template,
        subject: rendered.subject,
        variables: rendered.variables,
        html: rendered.html,
        text: rendered.text,
      };
      fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
      console.log(
        `[email] ${rendered.template} -> ${maskEmail(rendered.to)} (saved ${path.basename(file)})`,
      );
      return { messageId: `log:${path.basename(file)}` };
    },
  };
}
