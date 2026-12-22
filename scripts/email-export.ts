import fs from "node:fs";
import path from "node:path";
import { renderEmailForExport } from "../src/server/email/render";
import { EMAIL_TEMPLATES } from "../src/server/email/types";

const outDir = path.resolve(process.cwd(), "email-templates/msg91");
fs.mkdirSync(outDir, { recursive: true });
for (const template of EMAIL_TEMPLATES) {
  const { html, subject } = renderEmailForExport(template);
  fs.writeFileSync(path.join(outDir, `${template}.html`), html, "utf8");
  fs.writeFileSync(path.join(outDir, `${template}.subject.txt`), `${subject}\n`, "utf8");
}
console.log(`Exported ${EMAIL_TEMPLATES.length} email templates to email-templates/msg91/.`);
