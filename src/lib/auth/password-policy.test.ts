import { describe, expect, it } from "vitest";
import {
  COMMON_PASSWORDS,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordPolicyError,
} from "./password-policy";

describe("password policy", () => {
  it("enforces 10 to 128 characters", () => {
    expect(PASSWORD_MIN_LENGTH).toBe(10);
    expect(PASSWORD_MAX_LENGTH).toBe(128);
    expect(passwordPolicyError("short")).toMatch(/at least 10/);
    expect(passwordPolicyError("123456789")).toMatch(/at least 10/);
    expect(passwordPolicyError("zzzzzzzzzz")).toBeNull();
    expect(passwordPolicyError("z".repeat(128))).toBeNull();
    expect(passwordPolicyError("z".repeat(129))).toMatch(/at most 128/);
  });

  it("rejects the email address and its local part, case-insensitively", () => {
    expect(passwordPolicyError("Me@Example.com", "Me@Example.com")).toMatch(/email/);
    expect(passwordPolicyError("verylonglocal", "verylonglocal@example.com")).toMatch(/email/);
    expect(passwordPolicyError("not-the-email", "me@example.com")).toBeNull();
  });

  it("rejects the built-in common password list", () => {
    expect(COMMON_PASSWORDS.size).toBeGreaterThanOrEqual(100);
    expect(passwordPolicyError("password123")).toMatch(/common/);
    expect(passwordPolicyError("PASSWORD123")).toMatch(/common/);
    expect(passwordPolicyError("qwertyuiop")).toMatch(/common/);
    expect(passwordPolicyError("LetMeIn123")).toMatch(/common/);
    expect(passwordPolicyError("correct-horse-battery")).toBeNull();
  });

  it("has no composition rules (long lowercase or digits are fine)", () => {
    expect(passwordPolicyError("alllowercasephrase")).toBeNull();
    expect(passwordPolicyError("aaaaaaaaaa")).toBeNull();
    expect(passwordPolicyError("9876543210987654")).toBeNull();
  });
});
