import { describe, expect, it } from "vitest";
import { checkEnv } from "@/lib/env";

const secret = "x".repeat(48);
const google = {
  GOOGLE_CLIENT_ID: "123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "shh",
  ALLOWED_EMAILS: "owner@example.test",
};

function messages(env: Record<string, string>) {
  return checkEnv(env).map((issue) => `${issue.level}: ${issue.message}`);
}

describe("Gmail alerts env checks", () => {
  it("warns when Gmail alerts are enabled without Google client credentials", () => {
    const result = messages({
      SESSION_SECRET: secret,
      APP_PASSWORD: "pw-123456",
      GMAIL_ALERTS_ENABLED: "true",
    });
    expect(result.join()).toMatch(/GMAIL_ALERTS_ENABLED is true but GOOGLE_CLIENT_ID/);
  });

  it("does not warn for a complete Google setup", () => {
    expect(
      messages({
        SESSION_SECRET: secret,
        ...google,
        GMAIL_ALERTS_ENABLED: "true",
      }),
    ).toEqual([]);
  });

  it("stays quiet when the flag is off or false", () => {
    expect(
      messages({
        SESSION_SECRET: secret,
        APP_PASSWORD: "pw-123456",
        GMAIL_ALERTS_ENABLED: "false",
      }).join(),
    ).not.toMatch(/GMAIL_ALERTS_ENABLED/);
  });
});
