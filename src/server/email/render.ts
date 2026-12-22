import fs from "node:fs";
import path from "node:path";
import Handlebars from "handlebars";
import { EMAIL_TEMPLATE_META } from "./templates/meta";
import { isEmailTemplate, type EmailTemplate, type EmailVariables } from "./types";

const PREHEADER_MARKER = "<!--@@PREHEADER@@-->";
const BODY_MARKER = "<!--@@BODY@@-->";
const REASON_MARKER = "<!--@@REASON@@-->";

const sourceCache = new Map<string, string>();

function readTemplateFile(fileName: string): string {
  const dir = "src/server/email/templates";
  switch (fileName) {
    case "layout.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "layout.hbs"), "utf8");
    case "verify_email.html.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "verify_email.html.hbs"), "utf8");
    case "verify_email.txt.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "verify_email.txt.hbs"), "utf8");
    case "welcome.html.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "welcome.html.hbs"), "utf8");
    case "welcome.txt.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "welcome.txt.hbs"), "utf8");
    case "password_reset.html.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "password_reset.html.hbs"), "utf8");
    case "password_reset.txt.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "password_reset.txt.hbs"), "utf8");
    case "password_changed.html.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "password_changed.html.hbs"), "utf8");
    case "password_changed.txt.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "password_changed.txt.hbs"), "utf8");
    case "account_deleted.html.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "account_deleted.html.hbs"), "utf8");
    case "account_deleted.txt.hbs":
      return fs.readFileSync(path.join(process.cwd(), dir, "account_deleted.txt.hbs"), "utf8");
    default:
      throw new Error(`Unknown email template file "${fileName}".`);
  }
}

function loadSource(fileName: string): string {
  const cached = sourceCache.get(fileName);
  if (cached !== undefined) return cached;
  const contents = readTemplateFile(fileName);
  sourceCache.set(fileName, contents);
  return contents;
}

function hasVariable(variables: EmailVariables, key: string): boolean {
  if (!(key in variables)) return false;
  const value = variables[key];
  if (value === undefined || value === null) return false;
  if (typeof value === "number") return Number.isFinite(value);
  return typeof value === "string";
}

export function validateEmailVariables(template: EmailTemplate, variables: EmailVariables): void {
  const meta = EMAIL_TEMPLATE_META[template];
  if (!meta) {
    throw new TypeError(`Unknown email template "${String(template)}".`);
  }
  for (const key of meta.requiredVariables) {
    if (!hasVariable(variables, key)) {
      throw new TypeError(`Missing required variable "${key}" for email template "${template}".`);
    }
  }
  for (const key of meta.urlVariables) {
    const value = variables[key];
    if (typeof value !== "string" || !/^https?:\/\//i.test(value.trim())) {
      throw new TypeError(
        `Variable "${key}" for email template "${template}" must be an http:// or https:// URL.`,
      );
    }
  }
}

export type RenderedContent = {
  subject: string;
  preheader: string;
  html: string;
  text: string;
};

function escapeHtml(value: string | number): string {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
    .replace(/`/g, "&#x60;");
}

function escapeVariables(variables: EmailVariables): EmailVariables {
  const escaped: EmailVariables = {};
  for (const [key, value] of Object.entries(variables)) {
    escaped[key] = escapeHtml(value);
  }
  return escaped;
}

function compile(
  template: EmailTemplate,
  extension: "html.hbs" | "txt.hbs",
  variables: EmailVariables,
): string {
  const source = loadSource(`${template}.${extension}`);
  // HTML is escaped explicitly (values escaped before compiling) so URLs keep
  // "=" and "&" readable in the source while unsafe characters are neutralised.
  const render = Handlebars.compile(source, { noEscape: true });
  return render(extension === "txt.hbs" ? variables : escapeVariables(variables));
}

function escapeText(text: string): string {
  return escapeHtml(text);
}

export function renderEmail(template: EmailTemplate, variables: EmailVariables): RenderedContent {
  if (!isEmailTemplate(template)) {
    throw new TypeError(`Unknown email template "${String(template)}".`);
  }
  validateEmailVariables(template, variables);
  const meta = EMAIL_TEMPLATE_META[template];
  const layout = loadSource("layout.hbs");
  const htmlBody = compile(template, "html.hbs", variables);
  const text = compile(template, "txt.hbs", variables);
  const preheaderRender = Handlebars.compile(meta.preheader, { noEscape: true });
  const preheader = preheaderRender(escapeVariables(variables));
  const html = layout
    .split(PREHEADER_MARKER)
    .join(
      `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;color:#F7F7F5;">${preheader}</div>`,
    )
    .split(BODY_MARKER)
    .join(htmlBody)
    .split(REASON_MARKER)
    .join(escapeText(meta.reason));
  return { subject: meta.subject, preheader, html, text };
}

/** Builds the self-contained MSG91 template with layout inlined and {{variables}} kept. */
export function renderEmailForExport(template: EmailTemplate): { html: string; subject: string } {
  if (!isEmailTemplate(template)) {
    throw new TypeError(`Unknown email template "${String(template)}".`);
  }
  const meta = EMAIL_TEMPLATE_META[template];
  const layout = loadSource("layout.hbs");
  const htmlBody = loadSource(`${template}.html.hbs`);
  const preheader = Handlebars.compile(meta.preheader, { noEscape: true })({});
  const html = layout
    .split(PREHEADER_MARKER)
    .join(
      `<div style="display:none;font-size:1px;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden;color:#F7F7F5;">${preheader}</div>`,
    )
    .split(BODY_MARKER)
    .join(htmlBody)
    .split(REASON_MARKER)
    .join(escapeText(meta.reason));
  return { html, subject: meta.subject };
}
