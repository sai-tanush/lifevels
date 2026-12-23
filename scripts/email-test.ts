import { maskEmail } from "../src/server/email/mask";
import { resolveEmailProvider } from "../src/server/email/providers/config";
import { sampleVariables } from "../src/server/email/samples";
import { sendNow } from "../src/server/email/send";
import { EMAIL_TEMPLATES, isEmailTemplate } from "../src/server/email/types";

async function main() {
  const to = process.argv[2]?.trim();
  const templateArg = process.argv[3]?.trim() || "verify_email";
  if (!to) {
    console.error("Usage: npm run email:test -- <to> <template>");
    process.exit(1);
  }
  if (!isEmailTemplate(templateArg)) {
    console.error(`Unknown template "${templateArg}". Choose one of: ${EMAIL_TEMPLATES.join(", ")}`);
    process.exit(1);
  }
  const appUrl = process.env.APP_URL?.trim() || "https://planvell.example.com";
  const variables = sampleVariables(templateArg, appUrl);
  const provider = resolveEmailProvider();
  const result = await sendNow({ to, template: templateArg, variables });
  console.log(
    `[email:test] provider=${provider} template=${templateArg} to=${maskEmail(to)} messageId=${result.messageId ?? "(none)"}`,
  );
}

main().catch((error) => {
  console.error(`[email:test] failed: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
});
