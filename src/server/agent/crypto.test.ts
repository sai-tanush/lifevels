import { describe, expect, it } from "vitest";
import {
  AGENT_KEY_INFO,
  decryptAgentKey,
  deriveAgentKey,
  encryptAgentKey,
  keyLast4,
} from "./crypto";

const ENV = {
  SESSION_SECRET: "test-session-secret-0123456789abcdef",
  AGENT_SECRET: "test-agent-secret-0123456789abcdef",
};

describe("agent key encryption", () => {
  it("round-trips a key and uses the documented format", () => {
    const key = "sk-ant-test-1234567890";
    const encrypted = encryptAgentKey(key, ENV);
    expect(encrypted.startsWith("v1.")).toBe(true);
    expect(encrypted.split(".")).toHaveLength(4);
    expect(encrypted).not.toContain(key);
    expect(decryptAgentKey(encrypted, ENV)).toBe(key);
    expect(keyLast4(key)).toBe("7890");
  });

  it("prefers AGENT_SECRET over SESSION_SECRET and derives a 32-byte key", () => {
    const fromAgent = encryptAgentKey("hello", ENV);
    expect(decryptAgentKey(fromAgent, ENV)).toBe("hello");
    expect(() => decryptAgentKey(fromAgent, { SESSION_SECRET: ENV.SESSION_SECRET })).toThrow();
    expect(
      decryptAgentKey(fromAgent, {
        AGENT_SECRET: ENV.AGENT_SECRET,
        SESSION_SECRET: "different-secret-0123456789abcdef",
      }),
    ).toBe("hello");
    expect(deriveAgentKey("secret").length).toBe(32);
    expect(AGENT_KEY_INFO).toBe("planvell-agent-key-v1");
  });

  it("detects tampering and wrong shapes", () => {
    const encrypted = encryptAgentKey("sk-tamper-me", ENV);
    const parts = encrypted.split(".");
    const badTag = [...parts];
    badTag[2] = badTag[2].slice(0, -2) + (badTag[2].endsWith("AA") ? "BB" : "AA");
    expect(() => decryptAgentKey(badTag.join("."), ENV)).toThrow();
    const badCipher = [...parts];
    badCipher[3] = badCipher[3].slice(0, -1) + (badCipher[3].endsWith("A") ? "B" : "A");
    expect(() => decryptAgentKey(badCipher.join("."), ENV)).toThrow();
    expect(() => decryptAgentKey("v2.a.b.c", ENV)).toThrow();
    expect(() => decryptAgentKey("not-encrypted", ENV)).toThrow();
  });

  it("fails clearly when no secret is configured", () => {
    expect(() => encryptAgentKey("x", {})).toThrow(/secret/i);
  });
});
