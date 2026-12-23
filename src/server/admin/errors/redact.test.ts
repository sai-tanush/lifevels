import { describe, expect, it } from "vitest";
import { redact } from "./redact";

describe("redact", () => {
  it("removes emails completely", () => {
    const output = redact(
      "User jane.doe@example.com, owner+tag@sub.example.co.in and local@localhost failed to verify",
    );
    expect(output).not.toContain("jane.doe@example.com");
    expect(output).not.toContain("owner+tag@sub.example.co.in");
    expect(output).not.toContain("local@localhost");
    expect(output).not.toContain("@example.com");
    expect(output).toContain("[redacted-email]");
  });

  it("removes bearer, API, JWT-like and long opaque tokens", () => {
    const jwt =
      "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiJ1c2VyLTEyMyJ9.c2lnbmF0dXJlLXNlY3JldA";
    const input = [
      `Authorization: Bearer ${jwt}`,
      "api_key=sk_live_51Habcdefghijklmnop1234",
      "x-api-key: 9f8e7d6c5b4a39281706",
      "token=abcdef1234567890secret",
      "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
      "opaque abcdefghijklmnopqrstuvwxyz0123456789",
      "jwt header.payload.signature1234567890",
    ].join("\n");
    const output = redact(input);
    for (const secret of [
      jwt,
      "sk_live_51Habcdefghijklmnop1234",
      "9f8e7d6c5b4a39281706",
      "abcdef1234567890secret",
      "ghp_ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",
      "abcdefghijklmnopqrstuvwxyz0123456789",
      "header.payload.signature1234567890",
    ]) {
      expect(output).not.toContain(secret);
    }
    expect(output).toContain("[redacted-token]");
    expect(output).not.toMatch(/Bearer\s+eyJ/);
  });

  it("removes money amounts in symbol, prefix, suffix, grouped and decimal forms", () => {
    const output = redact(
      "Paid ₹1,200 then Rs. 1,50,000.00, $99.99, €42, 1200.50 and 1,250 or 500 INR",
    );
    for (const amount of ["1,200", "1,50,000", "99.99", "1200.50", "1,250", "500 INR"]) {
      expect(output).not.toContain(amount);
    }
    expect(output).toContain("[redacted-amount]");
  });

  it("strips URL query strings, fragments and URL credentials", () => {
    const output = redact(
      "Open https://app.example.com/reset?token=one-time-secret&email=jane@example.com#access_token=abc123 and /auth/callback?code=secret123 done",
    );
    expect(output).not.toContain("one-time-secret");
    expect(output).not.toContain("jane@example.com");
    expect(output).not.toContain("access_token");
    expect(output).not.toContain("secret123");
    expect(output).toContain("https://app.example.com/reset?[redacted]");
    expect(output).toContain("/auth/callback?[redacted]");
    expect(redact("https://user:pass@example.com/path")).not.toContain("user:pass");
  });

  it("replaces long digit runs, cards and UUIDs", () => {
    const output = redact(
      "card 4111111111111111 phone 9876543210 uuid 550e8400-e29b-41d4-a716-446655440000",
    );
    expect(output).not.toContain("4111111111111111");
    expect(output).not.toContain("9876543210");
    expect(output).not.toContain("550e8400-e29b-41d4-a716-446655440000");
    expect(output).toContain("[redacted-number]");
    expect(output).toContain("[redacted-id]");
  });

  it("keeps ordinary error text and short numbers intact", () => {
    const text = "TypeError: Cannot read properties of undefined (reading 'foo') after 3 tries";
    expect(redact(text)).toBe(text);
    expect(redact("at run (/app/src/server/foo.ts:123:45)")).toBe(
      "at run (/app/src/server/foo.ts:123:45)",
    );
  });
});
