import { describe, expect, it } from "vitest";
import { checkEnv } from "./env";

const secret = "x".repeat(48);
const google = {
  GOOGLE_CLIENT_ID: "123.apps.googleusercontent.com",
  GOOGLE_CLIENT_SECRET: "shh",
  ALLOWED_EMAILS: "me@gmail.com",
};

function messages(env: Record<string, string>) {
  return checkEnv(env).map((issue) => `${issue.level}: ${issue.message}`);
}

describe("checkEnv", () => {
  it("passes a complete Google setup", () => {
    expect(messages({ SESSION_SECRET: secret, ...google })).toEqual([]);
  });

  it("passes a password-only setup", () => {
    expect(messages({ SESSION_SECRET: secret, APP_PASSWORD: "a-real-password" })).toEqual([]);
  });

  it("flags a missing or example session secret", () => {
    expect(messages({ ...google })[0]).toMatch(/^error: SESSION_SECRET is missing/);
    expect(
      messages({ ...google, SESSION_SECRET: "replace-with-a-long-random-string-0000000" })[0],
    ).toMatch(/example value/);
  });

  it("needs at least one sign-in method", () => {
    expect(messages({ SESSION_SECRET: secret }).join()).toMatch(/No sign-in method/);
  });

  it("warns when nobody is allowed to sign in with Google", () => {
    const result = messages({
      SESSION_SECRET: secret,
      ...google,
      ALLOWED_EMAILS: "",
      APP_PASSWORD: "pw-123456",
    });
    expect(result.join()).toMatch(/ALLOWED_EMAILS is empty/);
  });

  it("catches half-set Google credentials and bad emails", () => {
    expect(
      messages({
        SESSION_SECRET: secret,
        GOOGLE_CLIENT_ID: google.GOOGLE_CLIENT_ID,
        APP_PASSWORD: "pw-123456",
      }).join(),
    ).toMatch(/only one is set/);
    expect(
      messages({ SESSION_SECRET: secret, ...google, ALLOWED_EMAILS: "me@gmail.com, nope" }).join(),
    ).toMatch(/invalid address: "nope"/);
  });

  it("treats the example password as an error in production", () => {
    const env = { SESSION_SECRET: secret, APP_PASSWORD: "change-me", NODE_ENV: "production" };
    expect(messages(env).join()).toMatch(/^error: APP_PASSWORD is still the example/);
  });

  it("validates signup mode, owner email and max users", () => {
    expect(messages({ SESSION_SECRET: secret, ...google, SIGNUP_MODE: "weird" }).join()).toMatch(
      /SIGNUP_MODE must be/,
    );
    expect(messages({ SESSION_SECRET: secret, ...google, OWNER_EMAIL: "nope" }).join()).toMatch(
      /OWNER_EMAIL is not a valid email/,
    );
    expect(messages({ SESSION_SECRET: secret, ...google, MAX_USERS: "lots" }).join()).toMatch(
      /MAX_USERS must be a positive whole number/,
    );
    expect(
      messages({ SESSION_SECRET: secret, ...google, OWNER_EMAIL: "me@gmail.com", MAX_USERS: "5" }),
    ).toEqual([]);
  });

  it("allows open signup with no allowlist", () => {
    expect(
      messages({
        SESSION_SECRET: secret,
        GOOGLE_CLIENT_ID: google.GOOGLE_CLIENT_ID,
        GOOGLE_CLIENT_SECRET: google.GOOGLE_CLIENT_SECRET,
        ALLOWED_EMAILS: "",
        SIGNUP_MODE: "open",
      }),
    ).toEqual([]);
  });

  it("flags the test-login secret alongside an https APP_URL", () => {
    expect(
      messages({
        SESSION_SECRET: secret,
        ...google,
        E2E_TEST_LOGIN_SECRET: "e2e-secret",
        APP_URL: "https://lifevels.example.com",
      }).join(),
    ).toMatch(/^error: E2E_TEST_LOGIN_SECRET is set while APP_URL is https/);
    expect(
      messages({
        SESSION_SECRET: secret,
        ...google,
        E2E_TEST_LOGIN_SECRET: "e2e-secret",
        APP_URL: "http://localhost:3000",
      }),
    ).toEqual([]);
  });

  it("warns when production has MCP enabled but no APP_URL", () => {
    const env = { SESSION_SECRET: secret, ...google, NODE_ENV: "production" };
    expect(messages(env).join()).toMatch(
      /AGENT_ENABLED is on but APP_URL is not set; \/api\/mcp rejects non-loopback hosts\. Set APP_URL to this server's address to use MCP\./,
    );
    expect(messages({ ...env, AGENT_ENABLED: "false" }).join()).not.toMatch(/AGENT_ENABLED is on/);
    expect(messages({ ...env, AGENT_ENABLED: "off" }).join()).not.toMatch(/AGENT_ENABLED is on/);
    expect(
      messages({ ...env, APP_URL: "https://lifevels.example.com" }).join(),
    ).not.toMatch(/AGENT_ENABLED is on/);
    expect(
      messages({ ...env, NODE_ENV: "development" }).join(),
    ).not.toMatch(/AGENT_ENABLED is on/);
  });

  it("checks APP_URL", () => {
    expect(messages({ SESSION_SECRET: secret, ...google, APP_URL: "not a url" }).join()).toMatch(
      /APP_URL is not a valid URL/,
    );
    expect(messages({ SESSION_SECRET: secret, ...google, NODE_ENV: "production" }).join()).toMatch(
      /APP_URL is not set/,
    );
  });
});
