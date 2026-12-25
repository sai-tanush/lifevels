import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderEmail } from "../render";
import { sampleVariables } from "../samples";
import { resolveEmailProvider, isEmailConfigured, isLogProviderAllowed, missingMsg91Keys } from "./config";
import { createLogProvider } from "./log";
import { EmailSendError } from "./types";

const tmpDirs: string[] = [];

function tmpDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "lifevels-log-mail-"));
  tmpDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.restoreAllMocks();
  for (const dir of tmpDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const fullMsg91 = {
  MSG91_AUTH_KEY: "key",
  MSG91_EMAIL_DOMAIN: "lifevels.example.com",
  MSG91_FROM_EMAIL: "no-reply@lifevels.example.com",
  MSG91_TEMPLATE_VERIFY_EMAIL: "t1",
  MSG91_TEMPLATE_WELCOME: "t2",
  MSG91_TEMPLATE_PASSWORD_RESET: "t3",
  MSG91_TEMPLATE_PASSWORD_CHANGED: "t4",
  MSG91_TEMPLATE_ACCOUNT_DELETED: "t5",
  MSG91_TEMPLATE_ACCOUNT_DELETION_SCHEDULED: "t6",
};

describe("email provider selection", () => {
  it("defaults to log outside production and none in production without config", () => {
    expect(resolveEmailProvider({ NODE_ENV: "development" })).toBe("log");
    expect(isEmailConfigured({ NODE_ENV: "development" })).toBe(true);
    expect(resolveEmailProvider({ NODE_ENV: "production" })).toBe("none");
    expect(isEmailConfigured({ NODE_ENV: "production" })).toBe(false);
  });

  it("honours E2E_ALLOW_TEST_LOGIN like test-login", () => {
    const base = { NODE_ENV: "production", E2E_TEST_LOGIN_SECRET: "e2e-secret" };
    expect(isLogProviderAllowed(base)).toBe(false);
    expect(resolveEmailProvider({ ...base, EMAIL_PROVIDER: "log" })).toBe("none");
    expect(isEmailConfigured({ ...base, EMAIL_PROVIDER: "log" })).toBe(false);
    const allowed = { ...base, E2E_ALLOW_TEST_LOGIN: "1" };
    expect(isLogProviderAllowed(allowed)).toBe(true);
    expect(resolveEmailProvider({ ...allowed, EMAIL_PROVIDER: "log" })).toBe("log");
    expect(isEmailConfigured({ ...allowed, EMAIL_PROVIDER: "log" })).toBe(true);
  });

  it("uses msg91 when MSG91_AUTH_KEY is set, but only when fully configured", () => {
    const partial = { NODE_ENV: "development", MSG91_AUTH_KEY: "key" };
    expect(resolveEmailProvider(partial)).toBe("msg91");
    expect(isEmailConfigured(partial)).toBe(false);
    expect(missingMsg91Keys(partial)).toEqual(
      expect.arrayContaining(["MSG91_EMAIL_DOMAIN", "MSG91_FROM_EMAIL", "MSG91_TEMPLATE_VERIFY_EMAIL"]),
    );
    expect(isEmailConfigured({ NODE_ENV: "production", ...fullMsg91 })).toBe(true);
    expect(isEmailConfigured({ NODE_ENV: "production", ...fullMsg91, EMAIL_PROVIDER: "log" })).toBe(
      false,
    );
  });
});

describe("log provider", () => {
  it("writes a JSON file and logs a masked address", async () => {
    const dir = tmpDir();
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const provider = createLogProvider({ NODE_ENV: "test", DEV_MAIL_DIR: dir });
    const variables = sampleVariables("verify_email");
    const content = renderEmail("verify_email", variables);
    await provider.send({
      to: "jane@example.com",
      subject: content.subject,
      html: content.html,
      text: content.text,
      template: "verify_email",
      variables,
    });
    const files = fs.readdirSync(dir);
    expect(files).toHaveLength(1);
    expect(files[0]).toMatch(/^\d+-verify_email\.json$/);
    const saved = JSON.parse(fs.readFileSync(path.join(dir, files[0]), "utf8"));
    expect(saved).toMatchObject({
      to: "jane@example.com",
      template: "verify_email",
      subject: content.subject,
      variables,
      html: content.html,
      text: content.text,
    });
    const printed = logSpy.mock.calls.map((call) => String(call[0])).join("\n");
    expect(printed).toContain("j***@example.com");
    expect(printed).not.toContain("jane@example.com");
  });

  it("is never active in production unless the e2e exception is on", async () => {
    const provider = createLogProvider({ NODE_ENV: "production", DEV_MAIL_DIR: tmpDir() });
    const variables = sampleVariables("welcome");
    const content = renderEmail("welcome", variables);
    const error = await provider
      .send({
        to: "jane@example.com",
        subject: content.subject,
        html: content.html,
        text: content.text,
        template: "welcome",
        variables,
      })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(EmailSendError);
    expect((error as EmailSendError).retryable).toBe(false);
  });
});
