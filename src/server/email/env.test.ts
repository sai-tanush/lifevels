import { describe, expect, it } from "vitest";
import { checkEnv } from "@/lib/env";
import { isMsg91Configured, missingMsg91Keys } from "@/server/email/providers/config";

const secret = "x".repeat(48);
const base = { SESSION_SECRET: secret, APP_PASSWORD: "a-real-password" };
const requiredMsg91 = {
  MSG91_AUTH_KEY: "super-secret-key-value",
  MSG91_EMAIL_DOMAIN: "lifevels.example.com",
  MSG91_FROM_EMAIL: "no-reply@lifevels.example.com",
  MSG91_TEMPLATE_VERIFY_EMAIL: "t1",
  MSG91_TEMPLATE_PASSWORD_RESET: "t3",
};
const fullMsg91 = {
  ...requiredMsg91,
  MSG91_TEMPLATE_WELCOME: "t2",
  MSG91_TEMPLATE_PASSWORD_CHANGED: "t4",
  MSG91_TEMPLATE_ACCOUNT_DELETED: "t5",
  MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED: "t6",
};

function messages(env: Record<string, string>) {
  return checkEnv(env).map((issue) => `${issue.level}: ${issue.message}`);
}

describe("email env checks", () => {
  it("warns for partially configured msg91 and names the missing keys", () => {
    const result = messages({ ...base, MSG91_AUTH_KEY: "super-secret-key-value" });
    const joined = result.join("\n");
    expect(joined).toMatch(/^warning: MSG91 email is partially configured; missing /m);
    expect(joined).toContain("MSG91_EMAIL_DOMAIN");
    expect(joined).toContain("MSG91_FROM_EMAIL");
    expect(joined).toContain("MSG91_TEMPLATE_VERIFY_EMAIL");
    expect(joined).toContain("MSG91_TEMPLATE_ACCOUNT_DELETED");
    expect(joined).not.toContain("super-secret-key-value");
  });

  it("treats only verify_email and password_reset template ids as required", () => {
    expect(missingMsg91Keys(requiredMsg91)).toEqual([]);
    expect(isMsg91Configured(requiredMsg91)).toBe(true);
    expect(missingMsg91Keys({ ...requiredMsg91, MSG91_TEMPLATE_PASSWORD_RESET: "" })).toEqual([
      "MSG91_TEMPLATE_PASSWORD_RESET",
    ]);
    expect(isMsg91Configured({ ...requiredMsg91, MSG91_TEMPLATE_VERIFY_EMAIL: "" })).toBe(false);
  });

  it("accepts a required msg91 setup and warns naming missing optional template ids", () => {
    const result = messages({ ...base, ...requiredMsg91 });
    expect(result).toEqual([
      "warning: MSG91 optional email templates are not configured; missing MSG91_TEMPLATE_WELCOME, MSG91_TEMPLATE_PASSWORD_CHANGED, MSG91_TEMPLATE_ACCOUNT_DELETED, MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED.",
    ]);
    expect(result.join()).not.toContain("error:");
  });

  it("accepts a complete msg91 setup", () => {
    expect(messages({ ...base, ...fullMsg91 })).toEqual([]);
    expect(
      messages({
        ...base,
        ...fullMsg91,
        NODE_ENV: "production",
        APP_URL: "https://lifevels.example.com",
      }),
    ).toEqual([]);
  });

  it("reports an info line when production has no email provider", () => {
    const result = messages({ ...base, NODE_ENV: "production" });
    expect(result).toContain("info: Email is off: sign-up and password reset are disabled");
  });

  it("does not report the info line when the e2e log provider is allowed in production", () => {
    const result = messages({
      ...base,
      NODE_ENV: "production",
      EMAIL_PROVIDER: "log",
      E2E_TEST_LOGIN_SECRET: "e2e-secret",
      E2E_ALLOW_TEST_LOGIN: "1",
    });
    expect(result).not.toContain("info: Email is off: sign-up and password reset are disabled");
  });

  it("reports the info line for EMAIL_PROVIDER=log in production without the e2e exception", () => {
    const result = messages({
      ...base,
      NODE_ENV: "production",
      EMAIL_PROVIDER: "log",
    });
    expect(result).toContain("info: Email is off: sign-up and password reset are disabled");
  });

  it("rejects an invalid EMAIL_PROVIDER", () => {
    expect(messages({ ...base, EMAIL_PROVIDER: "smtp" }).join()).toMatch(
      /^error: EMAIL_PROVIDER must be "msg91" or "log"/m,
    );
  });

  it("does not warn about email outside production by default", () => {
    const result = messages({ ...base });
    expect(result.filter((line) => line.includes("Email") || line.includes("MSG91"))).toEqual([]);
  });
});
