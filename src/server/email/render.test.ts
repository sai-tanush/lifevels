import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { renderEmail, renderEmailForExport } from "./render";
import { sampleVariables } from "./samples";
import { EMAIL_TEMPLATE_META } from "./templates/meta";
import { EMAIL_TEMPLATES, type EmailTemplate } from "./types";

const templatesDir = path.resolve(process.cwd(), "src/server/email/templates");

function templateVariables(file: string): string[] {
  const source = fs.readFileSync(path.join(templatesDir, file), "utf8");
  expect(source.includes("{{{")).toBe(false);
  return Array.from(source.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g), (match) => match[1]);
}

describe("email templates", () => {
  it("has no triple-stash in any template file", () => {
    const files = fs.readdirSync(templatesDir).filter((file) => file.endsWith(".hbs"));
    for (const file of files) {
      const source = fs.readFileSync(path.join(templatesDir, file), "utf8");
      expect(source.includes("{{{"), `${file} contains triple-stash`).toBe(false);
    }
  });

  it("uses every declared variable in html and text and no undeclared ones", () => {
    for (const template of EMAIL_TEMPLATES) {
      const required = [...EMAIL_TEMPLATE_META[template].requiredVariables];
      const htmlVars = templateVariables(`${template}.html.hbs`);
      const textVars = templateVariables(`${template}.txt.hbs`);
      expect(new Set(htmlVars)).toEqual(new Set(required));
      expect(new Set(textVars)).toEqual(new Set(required));

      const rendered = renderEmail(template, sampleVariables(template));
      expect(rendered.html.includes("{{")).toBe(false);
      expect(rendered.text.includes("{{")).toBe(false);
      for (const key of required) {
        const value = String(sampleVariables(template)[key]);
        expect(rendered.html, `${template} html missing ${key}`).toContain(value);
        expect(rendered.text, `${template} text missing ${key}`).toContain(value);
      }
    }
  });

  it("renders the expected subject, copy and layout shell", () => {
    for (const template of EMAIL_TEMPLATES) {
      const rendered = renderEmail(template, sampleVariables(template));
      expect(rendered.subject).toBe(EMAIL_TEMPLATE_META[template].subject);
      expect(rendered.html).toContain("<!doctype html>");
      expect(rendered.html).toContain('lang="en"');
      expect(rendered.html).toContain('dir="ltr"');
      expect(rendered.html).toContain("color-scheme");
      expect(rendered.html).toContain("max-width:600px");
      expect(rendered.html).toContain("Lifevels");
      expect(rendered.html).toContain(EMAIL_TEMPLATE_META[template].footer);
      expect(rendered.html).not.toContain("<style");
      expect(rendered.html).not.toContain("<img");
      expect(rendered.html).not.toContain("background-image");
    }
  });

  it("uses the expected button labels and primary button colour", () => {
    const verify = renderEmail("verify_email", sampleVariables("verify_email")).html;
    expect(verify).toContain(">Confirm email</a>");
    expect(verify).toContain("#1B6FC4");
    expect(verify).toContain("border-radius:6px");
    const reset = renderEmail("password_reset", sampleVariables("password_reset")).html;
    expect(reset).toContain(">Choose a new password</a>");
    const welcome = renderEmail("welcome", sampleVariables("welcome")).html;
    expect(welcome).toContain(">Open Lifevels</a>");
    expect(welcome).toContain("Set your theme and goals");
    expect(welcome).toContain("Drop your first task");
    expect(welcome).toContain("Connect Google Calendar");
    const changed = renderEmail("password_changed", sampleVariables("password_changed")).html;
    expect(changed).toContain("sign out everywhere from Settings");
    const deleted = renderEmail("account_deleted", sampleVariables("account_deleted")).html;
    expect(deleted).toContain("database file was deleted");
    expect(deleted).toContain("last email");
    const scheduled = renderEmail(
      "account_deletion_scheduled",
      sampleVariables("account_deletion_scheduled"),
    );
    expect(scheduled.subject).toBe("Your Lifevels account is scheduled for deletion");
    expect(scheduled.html).toContain("23 Dec 2026, 10:30 IST");
    expect(scheduled.html).toContain("Sign in before then to cancel");
    expect(scheduled.html).toContain(">Sign in to cancel</a>");
    expect(scheduled.html).toContain("https://lifevels.example.com/login");
    expect(scheduled.text).toContain("Sign in before then to cancel");
    expect(scheduled.text).toContain("https://lifevels.example.com/login");
  });

  it("uses natural per-template footer wording in html and text", () => {
    const footers: Record<EmailTemplate, string> = {
      verify_email:
        "You got this email because someone used this address to create a Lifevels account. If that wasn't you, you can ignore it.",
      welcome:
        "You got this email because someone used this address to create a Lifevels account. If that wasn't you, you can ignore it.",
      password_reset:
        "You got this email because someone used this address to ask for a Lifevels password reset. If that wasn't you, you can ignore it.",
      password_changed:
        "Your Lifevels password was just changed. If that wasn't you, reset your password now.",
      account_deleted:
        "You got this email because someone used this address to delete a Lifevels account. If that wasn't you, you can ignore it.",
      account_deletion_scheduled:
        "You got this email because someone asked to delete a Lifevels account. If that wasn't you, sign in before the deletion time to cancel.",
    };
    for (const template of EMAIL_TEMPLATES) {
      const rendered = renderEmail(template, sampleVariables(template));
      expect(rendered.html, `${template} html footer`).toContain(footers[template]);
      expect(rendered.text, `${template} text footer`).toContain(footers[template]);
      expect(rendered.html).not.toContain("@@");
      expect(rendered.text).not.toContain("@@");
    }
  });

  it("builds sample links for the real verify-email and reset-password routes", () => {
    expect(sampleVariables("verify_email").verifyUrl).toBe(
      "https://lifevels.example.com/verify-email?token=sample-token",
    );
    expect(sampleVariables("password_reset").resetUrl).toBe(
      "https://lifevels.example.com/reset-password?token=sample-token",
    );
  });

  it("escapes HTML in variables", () => {
    for (const template of ["verify_email", "account_deletion_scheduled"] as const) {
      const vars = {
        ...sampleVariables(template),
        name: '<script>alert("x")</script>',
      };
      const rendered = renderEmail(template, vars);
      expect(rendered.html).not.toContain("<script>");
      expect(rendered.html).toContain("&lt;script&gt;");
      expect(rendered.html).toContain("&quot;x&quot;");
    }
  });

  it("rejects non-http URLs", () => {
    for (const [template, key] of [
      ["verify_email", "verifyUrl"],
      ["verify_email", "appUrl"],
      ["password_reset", "resetUrl"],
      ["welcome", "appUrl"],
      ["password_changed", "appUrl"],
      ["account_deletion_scheduled", "loginUrl"],
    ] as const) {
      const vars = { ...sampleVariables(template), [key]: "javascript:alert(1)" };
      expect(() => renderEmail(template as EmailTemplate, vars)).toThrow(TypeError);
    }
    const dev = renderEmail("verify_email", {
      ...sampleVariables("verify_email"),
      verifyUrl: "http://localhost:3000/verify-email?token=abc",
    });
    expect(dev.html).toContain("http://localhost:3000/verify-email");
  });

  it("throws a TypeError for a missing variable", () => {
    const vars = { ...sampleVariables("verify_email") };
    delete vars.expiresInHours;
    expect(() => renderEmail("verify_email", vars)).toThrow(TypeError);
  });
});

describe("email export", () => {
  it("keeps placeholders in the self-contained MSG91 html", () => {
    for (const template of EMAIL_TEMPLATES) {
      const exported = renderEmailForExport(template);
      expect(exported.html).not.toContain("@@");
      expect(exported.html).toContain("max-width:600px");
      for (const variable of EMAIL_TEMPLATE_META[template].requiredVariables) {
        expect(exported.html).toContain(`{{${variable}}}`);
      }
      expect(exported.html).not.toContain("{{{");
    }
  });

  it("matches the committed files in email-templates/msg91", () => {
    const dir = path.resolve(process.cwd(), "email-templates/msg91");
    for (const template of EMAIL_TEMPLATES) {
      const { html, subject } = renderEmailForExport(template);
      const committedHtml = fs.readFileSync(path.join(dir, `${template}.html`), "utf8");
      const committedSubject = fs.readFileSync(path.join(dir, `${template}.subject.txt`), "utf8");
      expect(committedHtml, `${template}.html is out of date; run npm run email:export`).toBe(html);
      expect(committedSubject, `${template}.subject.txt is out of date`).toBe(`${subject}\n`);
    }
  });
});
